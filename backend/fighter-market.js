"use strict";

/* ZERO43 Fighter Market — isolated routes and additive tables.
   This module never changes National Boxer Vault profiles or fight history. */

async function ensureFighterMarketTables(pool) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS zero43_manager_fighter_links (
      id UUID PRIMARY KEY,
      manager_access_id UUID NOT NULL REFERENCES zero43_manager_access(id) ON DELETE CASCADE,
      national_fighter_id UUID NOT NULL REFERENCES zero43_national_fighters(id) ON DELETE CASCADE,
      status VARCHAR(20) NOT NULL DEFAULT 'approved' CHECK (status IN ('approved','revoked')),
      linked_by UUID NOT NULL,
      linked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE(manager_access_id,national_fighter_id)
    );
    CREATE INDEX IF NOT EXISTS zero43_manager_fighter_links_fighter_idx
      ON zero43_manager_fighter_links(national_fighter_id,status);
    CREATE TABLE IF NOT EXISTS zero43_fighter_market_listings (
      id UUID PRIMARY KEY,
      manager_access_id UUID NOT NULL REFERENCES zero43_manager_access(id) ON DELETE CASCADE,
      national_fighter_id UUID NOT NULL REFERENCES zero43_national_fighters(id) ON DELETE CASCADE,
      visibility VARCHAR(30) NOT NULL CHECK (visibility IN ('open','selected','private')),
      selected_promoter_ids UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
      preferred_division VARCHAR(100) DEFAULT '',
      preferred_rounds VARCHAR(40) DEFAULT '',
      availability_from DATE,
      availability_to DATE,
      location_preference VARCHAR(160) DEFAULT '',
      travel_available BOOLEAN NOT NULL DEFAULT FALSE,
      public_note TEXT DEFAULT '',
      private_minimum_purse NUMERIC(12,2),
      status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','withdrawn')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE(manager_access_id,national_fighter_id)
    );
    CREATE INDEX IF NOT EXISTS zero43_fighter_market_listings_browse_idx
      ON zero43_fighter_market_listings(status,visibility,updated_at DESC);
    CREATE TABLE IF NOT EXISTS zero43_fighter_market_offers (
      id UUID PRIMARY KEY,
      listing_id UUID NOT NULL REFERENCES zero43_fighter_market_listings(id) ON DELETE CASCADE,
      promoter_access_id UUID NOT NULL REFERENCES zero43_matchmaker_access(id) ON DELETE CASCADE,
      proposed_opponent VARCHAR(160) DEFAULT '',
      proposed_division VARCHAR(100) DEFAULT '',
      proposed_rounds VARCHAR(40) DEFAULT '',
      proposed_date DATE,
      proposed_venue VARCHAR(180) DEFAULT '',
      proposed_purse NUMERIC(12,2),
      travel_terms TEXT DEFAULT '',
      message TEXT DEFAULT '',
      status VARCHAR(24) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending','accepted','declined','countered','withdrawn')),
      manager_response TEXT DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS zero43_fighter_market_offers_listing_idx
      ON zero43_fighter_market_offers(listing_id,status,created_at DESC);
    CREATE INDEX IF NOT EXISTS zero43_fighter_market_offers_promoter_idx
      ON zero43_fighter_market_offers(promoter_access_id,status,created_at DESC);
  `);
}

function registerFighterMarketRoutes(deps) {
  const { app, pool, verifySupabaseUser, requireApprovedManager, requireApprovedMatchmaker,
    requireFighterMarketPasskey, requireAdmin, sendError, randomUUID } = deps;

  const requireApprovedPromoter = [
    requireApprovedMatchmaker,
    async (req,res,next) => {
      try {
        const r = await pool.query(
          "SELECT id,role_title,status FROM zero43_matchmaker_access WHERE id=$1 AND status='approved' LIMIT 1",
          [req.matchmaker.id]
        );
        if (!r.rows.length || !String(r.rows[0].role_title || '').toLowerCase().includes('promot')) {
          return sendError(res,403,"Fighter Market access is for approved promoter accounts. Apply as a promoter through the Promoter Desk.");
        }
        req.promoter = r.rows[0];
        next();
      } catch (e) {
        console.error("ZERO43 promoter market access check failed:",e.message);
        return sendError(res,500,"Unable to verify promoter access.");
      }
    }
  ];

  app.get("/api/manager/market/promoters",verifySupabaseUser,requireApprovedManager,requireFighterMarketPasskey,async(req,res)=>{
    try {
      const r=await pool.query("SELECT id,full_name,organisation,email FROM zero43_matchmaker_access WHERE status='approved' AND LOWER(role_title) LIKE '%promot%' ORDER BY full_name");
      res.json({success:true,data:r.rows});
    } catch(e) { return sendError(res,500,"Unable to load approved promoters."); }
  });

  app.get("/api/manager/market/fighters",verifySupabaseUser,requireApprovedManager,requireFighterMarketPasskey,async(req,res)=>{
    try {
      const r = await pool.query(`
        SELECT nf.id,nf.full_name,nf.ring_name,nf.gender,nf.weight_division,nf.location,
          nf.wins,nf.losses,nf.draws,nf.ko_wins,nf.photo_url,
          l.id AS listing_id,l.visibility,l.selected_promoter_ids,l.preferred_division,
          l.preferred_rounds,l.availability_from,l.availability_to,l.location_preference,
          l.travel_available,l.public_note,l.private_minimum_purse,
          l.status AS listing_status,l.updated_at AS listing_updated_at
        FROM zero43_manager_fighter_links link
        JOIN zero43_national_fighters nf ON nf.id=link.national_fighter_id
        LEFT JOIN zero43_fighter_market_listings l
          ON l.manager_access_id=link.manager_access_id AND l.national_fighter_id=nf.id
        WHERE link.manager_access_id=$1 AND link.status='approved'
          AND nf.verification_status IN ('verified','in_review')
        ORDER BY nf.full_name`,[req.manager.id]);
      res.json({success:true,data:r.rows});
    } catch(e) {
      console.error("ZERO43 manager market fighters failed:",e.message);
      return sendError(res,500,"Unable to load your linked fighters.");
    }
  });

  app.post("/api/manager/market/listings",verifySupabaseUser,requireApprovedManager,requireFighterMarketPasskey,async(req,res)=>{
    try {
      const fighterId=String(req.body.fighter_id||"").trim();
      const visibility=String(req.body.visibility||"").toLowerCase();
      const selected=Array.isArray(req.body.selected_promoter_ids)
        ? [...new Set(req.body.selected_promoter_ids.map(String))].slice(0,100) : [];
      const division=String(req.body.preferred_division||"").trim().slice(0,100);
      const rounds=String(req.body.preferred_rounds||"").trim().slice(0,40);
      const from=String(req.body.availability_from||"").trim();
      const to=String(req.body.availability_to||"").trim();
      const location=String(req.body.location_preference||"").trim().slice(0,160);
      const note=String(req.body.public_note||"").trim().slice(0,1000);
      const travel=Boolean(req.body.travel_available);
      if(!fighterId||!["open","selected","private"].includes(visibility))
        return sendError(res,400,"Choose a linked boxer and a valid visibility setting.");
      const ownership=await pool.query(`
        SELECT 1 FROM zero43_manager_fighter_links link
        JOIN zero43_national_fighters nf ON nf.id=link.national_fighter_id
        WHERE link.manager_access_id=$1 AND link.national_fighter_id=$2
          AND link.status='approved' AND nf.verification_status IN ('verified','in_review') LIMIT 1`,
        [req.manager.id,fighterId]);
      if(!ownership.rows.length)
        return sendError(res,403,"You can list only a boxer officially linked to your approved manager account. Ask ZERO43 Admin to verify the association.");
      if(visibility!=="open" && !selected.length)
        return sendError(res,400,"Choose at least one approved promoter for Selected Promoters or Private / Invitation Only visibility.");
      if(selected.length) {
        const approved=await pool.query(
          "SELECT id FROM zero43_matchmaker_access WHERE id=ANY($1::uuid[]) AND status='approved' AND LOWER(role_title) LIKE '%promot%'",
          [selected]);
        if(approved.rows.length!==selected.length)
          return sendError(res,400,"One or more selected accounts are not approved promoters.");
      }
      if(from&&to&&new Date(from)>new Date(to))
        return sendError(res,400,"The availability end date must be on or after the start date.");
      const minPurse=req.body.private_minimum_purse==null||req.body.private_minimum_purse===""?null:Number(req.body.private_minimum_purse);
      if(minPurse!==null&&(!Number.isFinite(minPurse)||minPurse<0))
        return sendError(res,400,"Enter a valid private minimum purse.");
      const saved=await pool.query(`
        INSERT INTO zero43_fighter_market_listings(
          id,manager_access_id,national_fighter_id,visibility,selected_promoter_ids,
          preferred_division,preferred_rounds,availability_from,availability_to,
          location_preference,travel_available,public_note,private_minimum_purse,status)
        VALUES($1,$2,$3,$4,$5::uuid[],$6,$7,NULLIF($8,'')::date,NULLIF($9,'')::date,$10,$11,$12,$13,'active')
        ON CONFLICT(manager_access_id,national_fighter_id) DO UPDATE SET
          visibility=EXCLUDED.visibility,selected_promoter_ids=EXCLUDED.selected_promoter_ids,
          preferred_division=EXCLUDED.preferred_division,preferred_rounds=EXCLUDED.preferred_rounds,
          availability_from=EXCLUDED.availability_from,availability_to=EXCLUDED.availability_to,
          location_preference=EXCLUDED.location_preference,travel_available=EXCLUDED.travel_available,
          public_note=EXCLUDED.public_note,private_minimum_purse=EXCLUDED.private_minimum_purse,
          status='active',updated_at=NOW()
        RETURNING id,national_fighter_id,visibility,status,updated_at`,
        [randomUUID(),req.manager.id,fighterId,visibility,selected,division,rounds,from,to,location,travel,note,minPurse]);
      res.status(201).json({success:true,data:saved.rows[0],
        message:"Fighter Market listing saved. Public fighter profiles and National Boxer Vault records are unchanged."});
    } catch(e) {
      console.error("ZERO43 manager market listing save failed:",e.message);
      return sendError(res,500,"Unable to save this Fighter Market listing.");
    }
  });

  app.patch("/api/manager/market/listings/:id",verifySupabaseUser,requireApprovedManager,requireFighterMarketPasskey,async(req,res)=>{
    try {
      const status=String(req.body.status||"").toLowerCase();
      if(!["active","paused","withdrawn"].includes(status))
        return sendError(res,400,"Choose active, paused or withdrawn.");
      const r=await pool.query(
        "UPDATE zero43_fighter_market_listings SET status=$3,updated_at=NOW() WHERE id=$1 AND manager_access_id=$2 RETURNING id,status,updated_at",
        [req.params.id,req.manager.id,status]);
      if(!r.rows.length)return sendError(res,404,"Your listing was not found.");
      res.json({success:true,data:r.rows[0]});
    } catch(e) { return sendError(res,500,"Unable to update the listing."); }
  });

  app.get("/api/promoter/market/listings",verifySupabaseUser,...requireApprovedPromoter,requireFighterMarketPasskey,async(req,res)=>{
    try {
      const r=await pool.query(`
        SELECT l.id AS listing_id,l.visibility,l.preferred_division,l.preferred_rounds,
          l.availability_from,l.availability_to,l.location_preference,l.travel_available,
          l.public_note,l.updated_at,
          nf.id AS fighter_id,nf.full_name,nf.ring_name,nf.gender,nf.weight_division,
          nf.location,nf.wins,nf.losses,nf.draws,nf.ko_wins,nf.photo_url,
          ma.full_name AS manager_name,ma.organisation AS manager_organisation
        FROM zero43_fighter_market_listings l
        JOIN zero43_national_fighters nf ON nf.id=l.national_fighter_id
        JOIN zero43_manager_access ma ON ma.id=l.manager_access_id
        WHERE l.status='active'
          AND (l.visibility='open' OR $1::uuid=ANY(l.selected_promoter_ids))
          AND nf.verification_status IN ('verified','in_review')
        ORDER BY l.updated_at DESC LIMIT 500`,[req.promoter.id]);
      res.json({success:true,data:r.rows});
    } catch(e) {
      console.error("ZERO43 promoter market browse failed:",e.message);
      return sendError(res,500,"Unable to load available fighters.");
    }
  });

  app.post("/api/promoter/market/offers",verifySupabaseUser,...requireApprovedPromoter,requireFighterMarketPasskey,async(req,res)=>{
    try {
      const listingId=String(req.body.listing_id||"").trim();
      const opponent=String(req.body.proposed_opponent||"").trim().slice(0,160);
      const division=String(req.body.proposed_division||"").trim().slice(0,100);
      const rounds=String(req.body.proposed_rounds||"").trim().slice(0,40);
      const date=String(req.body.proposed_date||"").trim();
      const venue=String(req.body.proposed_venue||"").trim().slice(0,180);
      const purse=req.body.proposed_purse==null||req.body.proposed_purse===""?null:Number(req.body.proposed_purse);
      const travel=String(req.body.travel_terms||"").trim().slice(0,1000);
      const message=String(req.body.message||"").trim().slice(0,1500);
      if(!listingId||(!opponent&&!message))return sendError(res,400,"Choose a fighter and include an opponent proposal or message.");
      if(purse!==null&&(!Number.isFinite(purse)||purse<0))return sendError(res,400,"Enter a valid proposed purse.");
      const visible=await pool.query(`
        SELECT l.id FROM zero43_fighter_market_listings l
        WHERE l.id=$1 AND l.status='active'
          AND (l.visibility='open' OR $2::uuid=ANY(l.selected_promoter_ids)) LIMIT 1`,
        [listingId,req.promoter.id]);
      if(!visible.rows.length)return sendError(res,403,"This fighter is not available to your promoter account.");
      const saved=await pool.query(`
        INSERT INTO zero43_fighter_market_offers(
          id,listing_id,promoter_access_id,proposed_opponent,proposed_division,
          proposed_rounds,proposed_date,proposed_venue,proposed_purse,travel_terms,message)
        VALUES($1,$2,$3,$4,$5,$6,NULLIF($7,'')::date,$8,$9,$10,$11)
        RETURNING id,status,created_at`,
        [randomUUID(),listingId,req.promoter.id,opponent,division,rounds,date,venue,purse,travel,message]);
      res.status(201).json({success:true,data:saved.rows[0],message:"Your fight proposal has been sent to the manager."});
    } catch(e) {
      console.error("ZERO43 promoter market offer failed:",e.message);
      return sendError(res,500,"Unable to send this fight proposal.");
    }
  });

  app.get("/api/manager/market/offers",verifySupabaseUser,requireApprovedManager,requireFighterMarketPasskey,async(req,res)=>{
    try {
      const r=await pool.query(`
        SELECT o.id,o.status,o.proposed_opponent,o.proposed_division,o.proposed_rounds,
          o.proposed_date,o.proposed_venue,o.proposed_purse,o.travel_terms,o.message,
          o.manager_response,o.created_at,nf.full_name AS fighter_name,nf.ring_name,
          p.full_name AS promoter_name,p.organisation AS promoter_organisation
        FROM zero43_fighter_market_offers o
        JOIN zero43_fighter_market_listings l ON l.id=o.listing_id
        JOIN zero43_national_fighters nf ON nf.id=l.national_fighter_id
        JOIN zero43_matchmaker_access p ON p.id=o.promoter_access_id
        WHERE l.manager_access_id=$1 ORDER BY o.created_at DESC LIMIT 300`,[req.manager.id]);
      res.json({success:true,data:r.rows});
    } catch(e) {
      console.error("ZERO43 manager market offers failed:",e.message);
      return sendError(res,500,"Unable to load fight proposals.");
    }
  });

  app.patch("/api/manager/market/offers/:id",verifySupabaseUser,requireApprovedManager,requireFighterMarketPasskey,async(req,res)=>{
    try {
      const hasStatus=Object.prototype.hasOwnProperty.call(req.body||{},"status");
      const hasResponse=Object.prototype.hasOwnProperty.call(req.body||{},"manager_response");
      if(!hasStatus&&!hasResponse)return sendError(res,400,"No proposal changes were supplied.");
      const status=hasStatus?String(req.body.status||"").toLowerCase():null;
      const response=hasResponse?String(req.body.manager_response||"").trim().slice(0,1500):null;
      if(hasStatus&&!["accepted","declined","countered"].includes(status))
        return sendError(res,400,"Choose accept, decline or counter.");
      if(status==="countered"&&!response)
        return sendError(res,400,"Add your counteroffer details before sending.");
      const r=await pool.query(`
        UPDATE zero43_fighter_market_offers o
        SET status=COALESCE($3,o.status),
            manager_response=CASE WHEN $4::boolean THEN COALESCE($5,'') ELSE o.manager_response END,
            updated_at=NOW()
        FROM zero43_fighter_market_listings l
        WHERE o.id=$1 AND o.listing_id=l.id AND l.manager_access_id=$2
        RETURNING o.id,o.status,o.manager_response,o.updated_at`,
        [req.params.id,req.manager.id,status,hasResponse,response]);
      if(!r.rows.length)return sendError(res,404,"This fight proposal was not found on your listings.");
      res.json({success:true,data:r.rows[0]});
    } catch(e) { return sendError(res,500,"Unable to update this fight proposal."); }
  });

  app.delete("/api/manager/market/offers/:id",verifySupabaseUser,requireApprovedManager,requireFighterMarketPasskey,async(req,res)=>{
    try {
      const r=await pool.query(`
        DELETE FROM zero43_fighter_market_offers o
        USING zero43_fighter_market_listings l
        WHERE o.id=$1 AND o.listing_id=l.id AND l.manager_access_id=$2
        RETURNING o.id`,[req.params.id,req.manager.id]);
      if(!r.rows.length)return sendError(res,404,"This fight proposal was not found on your listings.");
      res.json({success:true,data:r.rows[0],message:"Incoming fight proposal deleted from your Manager Control Room."});
    } catch(e) { return sendError(res,500,"Unable to delete this fight proposal."); }
  });

  app.get("/api/promoter/market/offers",verifySupabaseUser,...requireApprovedPromoter,requireFighterMarketPasskey,async(req,res)=>{
    try {
      const r=await pool.query(`
        SELECT o.id,o.status,o.proposed_opponent,o.proposed_division,o.proposed_rounds,
          o.proposed_date,o.proposed_venue,o.proposed_purse,o.travel_terms,o.message,
          o.manager_response,o.created_at,nf.full_name AS fighter_name,nf.ring_name
        FROM zero43_fighter_market_offers o
        JOIN zero43_fighter_market_listings l ON l.id=o.listing_id
        JOIN zero43_national_fighters nf ON nf.id=l.national_fighter_id
        WHERE o.promoter_access_id=$1 ORDER BY o.created_at DESC LIMIT 300`,[req.promoter.id]);
      res.json({success:true,data:r.rows});
    } catch(e) { return sendError(res,500,"Unable to load your fight proposals."); }
  });

  app.get("/api/admin/network/manager-fighter-links",verifySupabaseUser,requireAdmin,async(req,res)=>{
    try {
      const links=await pool.query(`
        SELECT link.id,link.status,link.linked_at,ma.id AS manager_access_id,
          ma.full_name AS manager_name,ma.email AS manager_email,nf.id AS fighter_id,
          nf.full_name AS fighter_name,nf.ring_name,nf.weight_division
        FROM zero43_manager_fighter_links link
        JOIN zero43_manager_access ma ON ma.id=link.manager_access_id
        JOIN zero43_national_fighters nf ON nf.id=link.national_fighter_id
        ORDER BY link.updated_at DESC`);
      const managers=await pool.query("SELECT id,full_name,email,status FROM zero43_manager_access WHERE status='approved' ORDER BY full_name");
      const fighters=await pool.query("SELECT id,full_name,ring_name,weight_division FROM zero43_national_fighters WHERE verification_status IN ('verified','in_review') ORDER BY full_name LIMIT 3000");
      res.json({success:true,data:links.rows,managers:managers.rows,fighters:fighters.rows});
    } catch(e) { return sendError(res,500,"Unable to load manager-fighter associations."); }
  });

  app.post("/api/admin/network/manager-fighter-links",verifySupabaseUser,requireAdmin,async(req,res)=>{
    try {
      const managerId=String(req.body.manager_access_id||"").trim();
      const fighterId=String(req.body.fighter_id||"").trim();
      if(!managerId||!fighterId)return sendError(res,400,"Choose an approved manager and a National Boxer Vault fighter.");
      const manager=await pool.query("SELECT id FROM zero43_manager_access WHERE id=$1 AND status='approved'",[managerId]);
      const fighter=await pool.query("SELECT id FROM zero43_national_fighters WHERE id=$1 AND verification_status IN ('verified','in_review')",[fighterId]);
      if(!manager.rows.length||!fighter.rows.length)return sendError(res,400,"The manager must be approved and the boxer must exist in the National Boxer Vault.");
      const existingLink=await pool.query("SELECT ma.full_name FROM zero43_manager_fighter_links link JOIN zero43_manager_access ma ON ma.id=link.manager_access_id WHERE link.national_fighter_id=$1 AND link.status='approved' AND link.manager_access_id<>$2 LIMIT 1",[fighterId,managerId]);
      if(existingLink.rows.length)return res.status(409).json({success:false,error:"This boxer is already linked to "+existingLink.rows[0].full_name+". Revoke the previous link before assigning a different manager."});
      const r=await pool.query(`
        INSERT INTO zero43_manager_fighter_links(id,manager_access_id,national_fighter_id,status,linked_by)
        VALUES($1,$2,$3,'approved',$4)
        ON CONFLICT(manager_access_id,national_fighter_id)
        DO UPDATE SET status='approved',linked_by=EXCLUDED.linked_by,updated_at=NOW()
        RETURNING id,status,linked_at`,[randomUUID(),managerId,fighterId,req.authUser.id]);
      res.status(201).json({success:true,data:r.rows[0],message:"Manager-fighter association approved. The manager can now list this boxer in Fighter Market."});
    } catch(e) {
      console.error("ZERO43 admin manager-fighter link failed:",e.message);
      return sendError(res,500,"Unable to approve this manager-fighter association.");
    }
  });

  app.delete("/api/admin/network/manager-fighter-links/:id",verifySupabaseUser,requireAdmin,async(req,res)=>{
    try {
      const r=await pool.query(
        "UPDATE zero43_manager_fighter_links SET status='revoked',linked_by=$2,updated_at=NOW() WHERE id=$1 RETURNING id,status",
        [req.params.id,req.authUser.id]);
      if(!r.rows.length)return sendError(res,404,"Manager-fighter association not found.");
      await pool.query(`
        UPDATE zero43_fighter_market_listings SET status='withdrawn',updated_at=NOW()
        WHERE id IN (SELECT l.id FROM zero43_fighter_market_listings l
          JOIN zero43_manager_fighter_links x
            ON x.manager_access_id=l.manager_access_id AND x.national_fighter_id=l.national_fighter_id
          WHERE x.id=$1)`,[req.params.id]);
      res.json({success:true,data:r.rows[0]});
    } catch(e) { return sendError(res,500,"Unable to revoke this association."); }
  });
}

module.exports = { ensureFighterMarketTables, registerFighterMarketRoutes };
