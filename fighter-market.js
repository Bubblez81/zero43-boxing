/* ZERO43 Fighter Market UI — kept separate from Fighter Search and the Intelligence Desks. */
(function(){
  "use strict";
  const STYLE = `
  .z43-market{display:grid;gap:16px;margin:18px 0 40px;min-width:0}
  .z43-market-intro{padding:18px;background:linear-gradient(135deg,#17140e,#0b0b0b);border:1px solid #8f7137;border-radius:9px}
  .z43-market-intro h3{color:#f2d58b;font-size:19px;letter-spacing:1px;margin-bottom:8px}
  .z43-market-intro p,.z43-market-muted{color:#aaa;font-size:13px;line-height:1.65}
  .z43-market-tabs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}
  .z43-market-btn{background:#d6ad55;color:#080808;border:1px solid #d6ad55;border-radius:4px;padding:12px 14px;font-size:11px;font-weight:900;letter-spacing:.6px;cursor:pointer;min-height:44px}
  .z43-market-btn.secondary{background:#171717;color:#f2d58b}
  .z43-market-btn:disabled{opacity:.55;cursor:wait}
  .z43-market-panel{background:#141414;border:1px solid #39332a;border-radius:8px;padding:16px;min-width:0}
  .z43-market-panel h3{color:#f2d58b;font-size:15px;letter-spacing:.7px;margin:0 0 12px}
  .z43-market-panel label{display:block;color:#d6ad55;font-size:11px;font-weight:800;margin:12px 0 6px}
  .z43-market-panel input,.z43-market-panel select,.z43-market-panel textarea{width:100%;min-width:0;background:#080808;color:#fff;border:1px solid #514b40;border-radius:4px;padding:11px;font:inherit}
  .z43-market-panel textarea{min-height:75px;resize:vertical}
  .z43-market-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr));gap:12px}
  .z43-market-fighter{display:grid;grid-template-columns:86px minmax(0,1fr);gap:12px;align-items:start}
  .z43-market-photo{width:86px;height:106px;object-fit:cover;background:#090909;border:1px solid #51452f;border-radius:4px}
  .z43-market-record{color:#f2d58b;font-size:12px;font-weight:800;margin:6px 0}
  .z43-market-meta{color:#aaa;font-size:11px;line-height:1.6}
  .z43-market-badge{display:inline-block;border:1px solid #8f7137;color:#f2d58b;padding:4px 7px;border-radius:3px;font-size:9px;font-weight:900;letter-spacing:.5px;margin:4px 4px 4px 0}
  .z43-market-actions{display:flex;gap:7px;flex-wrap:wrap;margin-top:12px}
  .z43-market-actions .z43-market-btn{flex:1 1 120px}
  .z43-market-checks{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:6px;margin-top:7px}
  .z43-market-check{display:flex!important;align-items:center;gap:8px;padding:8px;background:#0a0a0a;border:1px solid #333;border-radius:4px;color:#ddd!important;margin:0!important;font-size:11px!important}
  .z43-market-check input{width:auto!important}
  .z43-market-divider{height:1px;background:#39332a;margin:15px 0}
  .z43-market-status{font-size:12px;line-height:1.6;color:#f2d58b;margin-top:9px;white-space:pre-wrap}
  .z43-market-offer{padding:13px;margin:9px 0;background:#0c0c0c;border:1px solid #39332a;border-radius:5px}
  .z43-market-offer strong{color:#f2d58b}
  @media(max-width:700px){.z43-market-panel{padding:13px}.z43-market-grid{grid-template-columns:minmax(0,1fr)}.z43-market-fighter{grid-template-columns:74px minmax(0,1fr)}.z43-market-photo{width:74px;height:94px}.z43-market-tabs{grid-template-columns:repeat(2,minmax(0,1fr))}}
  `;
  if(!document.getElementById("z43FighterMarketStyles")){
    const style=document.createElement("style");style.id="z43FighterMarketStyles";style.textContent=STYLE;document.head.appendChild(style);
  }
  const esc=v=>String(v==null?"":v).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const el=(tag,cls,txt)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt!=null)n.textContent=txt;return n;};
  const button=(label,fn,secondary=false)=>{const b=el("button","z43-market-btn"+(secondary?" secondary":""),label);b.type="button";b.addEventListener("click",fn);return b;};
  async function marketApi(path,options={}){
    const {data,error}=await supabaseClient.auth.getSession();
    if(error||!data.session?.access_token)throw new Error("Please sign in to your ZERO43 account.");
    const response=await fetch(API_BASE_URL+path,{...options,headers:{"Content-Type":"application/json","Authorization":"Bearer "+data.session.access_token,...(options.headers||{})}});
    const result=await response.json().catch(()=>({success:false,error:"The server returned an unreadable response."}));
    if(!response.ok||!result.success)throw new Error(result.error||"Fighter Market request failed.");
    return result;
  }
  function status(root,message){const n=root.querySelector(".z43-market-status")||root.appendChild(el("p","z43-market-status"));n.textContent=message;}
  function field(parent,label,type="text",value="",placeholder=""){
    const wrap=document.createElement("div"),l=el("label","",label),i=document.createElement(type==="textarea"?"textarea":"input");
    if(type!=="textarea")i.type=type;i.value=value??"";if(placeholder)i.placeholder=placeholder;
    wrap.append(l,i);parent.append(wrap);return i;
  }
  function panel(root,title,description){
    const p=el("section","z43-market-panel");p.append(el("h3","",title));
    if(description)p.append(el("p","z43-market-muted",description));root.append(p);return p;
  }
  function renderLanding(root){
    root.innerHTML="";
    const shell=el("div","z43-market");
    const intro=el("section","z43-market-intro");
    intro.append(el("h3","","ZERO43 FIGHTER MARKET"),el("p","","Approved managers list boxers. Promoters make fight offers."));
    const tabs=el("div","z43-market-tabs");
    tabs.append(button("MANAGER — LIST A BOXER",()=>renderManager(root)),button("PROMOTER — FIND A FIGHTER",()=>renderPromoter(root)));
    shell.append(intro,tabs);
    if(typeof isAdmin!=="undefined"&&isAdmin){
      const admin=panel(shell,"ZERO43 ADMIN — MANAGER / BOXER LINKS","");
      loadAdminLinks(admin);
    }
    root.append(shell);
  }
  function marketHasPasskeySession(session){
    try{
      const token=session&&session.access_token;if(!token)return false;
      const part=token.split(".")[1];if(!part)return false;
      const normalized=part.replace(/-/g,"+").replace(/_/g,"/");
      const payload=JSON.parse(atob(normalized.padEnd(Math.ceil(normalized.length/4)*4,"=")));
      const methods=Array.isArray(payload.amr)?payload.amr:[];
      return methods.some(item=>(typeof item==="string"?item:item&&item.method)==="passkey");
    }catch(_){return false;}
  }
  function marketPasskeyGate(root,role,onReady){
    const p=panel(root,"FIGHTER MARKET — SECURE ACCESS","Use the passkey already registered to your account. Your device will verify you with face recognition, fingerprint or its screen-lock PIN. No email or password is needed for normal Fighter Market sign-in.");
    const msg=el("p","z43-market-status","Tap once to open your device's passkey verification prompt.");
    p.append(msg);
    const signIn=button("SIGN IN WITH FACE / FINGERPRINT",async()=>{
      signIn.disabled=true;
      msg.textContent="Opening your device's passkey verification...";
      try{
        if(!window.PublicKeyCredential||!navigator.credentials)throw new Error("Passkeys are not supported by this browser. Please use an up-to-date Chrome, Edge or Safari browser.");
        const {data,error}=await supabaseClient.auth.signInWithPasskey();
        if(error)throw error;
        if(!data||!data.session)throw new Error("Your device did not complete passkey sign-in. Please try again.");
        msg.textContent="Identity verified. Opening Fighter Market...";
        await onReady();
      }catch(e){
        msg.textContent=e.message||"Passkey sign-in failed. Please try again.";
        signIn.disabled=false;
      }
    });
    p.append(signIn);
    p.append(button("FIRST-TIME ACCOUNT SETUP",()=>authPanel(root,role,onReady),true));
  }
  function authPanel(root,role,onReady){
    const p=panel(root,role+" ACCOUNT","Sign in or create an account. Market access is enabled only after ZERO43 administrator approval.");
    const email=field(p,"EMAIL ADDRESS","email","","Email address"),password=field(p,"PASSWORD","password","","At least 8 characters");
    const msg=el("p","z43-market-status");p.append(msg);
    p.append(button("SIGN IN",async()=>{
      msg.textContent="Signing in for first-time setup...";
      try{const {error}=await supabaseClient.auth.signInWithPassword({email:email.value.trim(),password:password.value});if(error)throw error;msg.textContent="Account verified. Register a passkey below once, then use face, fingerprint or your device PIN for future Fighter Market sign-ins.";}
      catch(e){msg.textContent=e.message;}
    }));
    p.append(button("REGISTER PASSKEY — FIRST TIME ONLY",async()=>{
      msg.textContent="Registering this device's passkey...";
      try{
        const {data,error:sessionError}=await supabaseClient.auth.getSession();
        if(sessionError)throw sessionError;
        if(!data.session)throw new Error("Sign in to your ZERO43 account first.");
        const {error}=await supabaseClient.auth.registerPasskey();if(error)throw error;
        const {error:outError}=await supabaseClient.auth.signOut();if(outError)throw outError;
        msg.textContent="Passkey registered. From now on, use face, fingerprint or your device PIN to enter.";
        p.remove();
        marketPasskeyGate(root,role,onReady);
      }catch(e){msg.textContent=e.message||"Passkey registration failed.";}
    },true));
    p.append(button("CREATE ACCOUNT",async()=>{
      msg.textContent="Creating account...";
      try{
        if(!email.value.trim()||password.value.length<8)throw new Error("Enter your email and a password of at least 8 characters.");
        const {data,error}=await supabaseClient.auth.signUp({email:email.value.trim(),password:password.value,options:{emailRedirectTo:window.location.origin+window.location.pathname}});
        if(error)throw error;
        if(!data.session)msg.textContent="Account created. Confirm your email, then return and complete first-time passkey setup.";
        else msg.textContent="Account created and verified. Register a passkey below once to enable passwordless Fighter Market access.";
      }catch(e){msg.textContent=e.message;}
    },true));
    p.append(button("BACK TO FIGHTER MARKET",()=>renderLanding(root),true));
  }
  async function renderManager(root){
    root.innerHTML="";const shell=el("div","z43-market");root.append(shell);
    const back=button("← FIGHTER MARKET HOME",()=>renderLanding(root),true);shell.append(back);
    try{
      const {data,error}=await supabaseClient.auth.getSession();if(error)throw error;
      if(!data.session){marketPasskeyGate(shell,"MANAGER",()=>renderManager(root));return;}
      const access=await marketApi("/api/manager/access");
      if(!access.application){renderManagerApplication(shell);return;}
      if(access.application.status!=="approved"){
        const p=panel(shell,"MANAGER APPLICATION — "+String(access.application.status).toUpperCase(),"Your manager application is awaiting ZERO43 administrator review. Boxer listing is locked until approval.");
        p.append(el("p","z43-market-muted","Account: "+(access.application.email||"")));
        p.append(button("CHECK APPROVAL STATUS",()=>renderManager(root)));
        return;
      }
      if(!marketHasPasskeySession(data.session)){marketPasskeyGate(shell,"MANAGER",()=>renderManager(root));return;}
      const intro=panel(shell,"MANAGER CONTROL ROOM","Only boxers officially linked to your approved manager account can be listed. Your private minimum purse is never shown to promoters.");
      const content=el("div","z43-market-grid");shell.append(content);
      const [fighters,promoters,offers]=await Promise.all([
        marketApi("/api/manager/market/fighters"),
        marketApi("/api/manager/market/promoters"),
        marketApi("/api/manager/market/offers")
      ]);
      intro.append(el("p","z43-market-muted",(fighters.data||[]).length+" linked boxer(s) available for management."));
      if(!(fighters.data||[]).length){
        const empty=panel(content,"NO BOXERS LINKED YET","ZERO43 Admin must verify and link the boxer to your approved manager account before you can publish a listing.");
        empty.append(el("p","z43-market-muted","Your public manager profile and the National Boxer Vault are not changed by this step."));
      }
      (fighters.data||[]).forEach(f=>renderManagerFighter(content,f,promoters.data||[],root));
      const offerPanel=panel(shell,"FIGHT PROPOSALS","Review proposals sent by approved promoters. Accept, decline or counter with your own terms.");
      renderManagerOffers(offerPanel,offers.data||[],root);
    }catch(e){
      if(/sign in/i.test(e.message)){authPanel(shell,"MANAGER",()=>renderManager(root));}
      else{const p=panel(shell,"MANAGER ACCESS",e.message);p.append(button("RETRY",()=>renderManager(root)));}
    }
  }
  function renderManagerApplication(root){
    const p=panel(root,"APPLY FOR MANAGER ACCESS","Applications are reviewed by ZERO43. You must use the account that will manage the boxer listings.");
    const name=field(p,"FULL NAME"),org=field(p,"GYM / ORGANISATION"),phone=field(p,"CONTACT NUMBER","tel"),reason=field(p,"BOXERS YOU MANAGE / EXPERIENCE","textarea");
    const msg=el("p","z43-market-status");p.append(button("SUBMIT MANAGER APPLICATION",async()=>{
      try{await marketApi("/api/manager/apply",{method:"POST",body:JSON.stringify({full_name:name.value.trim(),organisation:org.value.trim(),contact_number:phone.value.trim(),reason:reason.value.trim()})});msg.textContent="Application submitted. ZERO43 will review it."; }catch(e){msg.textContent=e.message;}
    }),msg);
  }
  function renderManagerFighter(root,f,promoters){
    const p=el("article","z43-market-panel");
    const top=el("div","z43-market-fighter");
    const img=el("img","z43-market-photo");img.src=f.photo_url||"";img.alt=f.full_name;img.onerror=()=>{img.style.visibility="hidden";};
    const details=document.createElement("div");details.append(el("h3","",f.full_name+(f.ring_name?" — "+f.ring_name:"")),el("p","z43-market-record",(f.wins||0)+" W  ·  "+(f.losses||0)+" L  ·  "+(f.draws||0)+" D  ·  "+(f.ko_wins||0)+" KO"));
    details.append(el("p","z43-market-meta",[f.gender,f.weight_division,f.location].filter(Boolean).join(" · ")));
    top.append(img,details);p.append(top);
    const existing=f.listing_id;
    const vis=document.createElement("select");
    [["open","Open to All Approved Promoters"],["selected","Selected Promoters"],["private","Private / Invitation Only"]].forEach(([v,t])=>{const o=document.createElement("option");o.value=v;o.textContent=t;vis.append(o);});
    vis.value=f.visibility||"open";
    const division=field(p,"PREFERRED WEIGHT / DIVISION","text",f.preferred_division||f.weight_division||"");
    const rounds=field(p,"PREFERRED ROUNDS","text",f.preferred_rounds||"");
    const from=field(p,"AVAILABLE FROM","date",f.availability_from||"");
    const to=field(p,"AVAILABLE UNTIL","date",f.availability_to||"");
    const location=field(p,"LOCATION / TRAVEL PREFERENCE","text",f.location_preference||f.location||"");
    const note=field(p,"NOTE TO PROMOTERS","textarea",f.public_note||"");
    const purse=field(p,"PRIVATE MINIMUM PURSE (R) — MANAGER ONLY","number",f.private_minimum_purse||"");
    const travelWrap=el("label","z43-market-check");const travel=document.createElement("input");travel.type="checkbox";travel.checked=Boolean(f.travel_available);travelWrap.append(travel,document.createTextNode(" Travel available"));p.append(travelWrap);
    p.append(el("label","","VISIBILITY"));p.append(vis);
    const promoterWrap=el("div","z43-market-checks");
    const promoterChecks=[];
    promoters.forEach(pr=>{
      const l=el("label","z43-market-check");const c=document.createElement("input");c.type="checkbox";c.value=pr.id;c.checked=(f.selected_promoter_ids||[]).includes(pr.id);l.append(c,document.createTextNode(pr.full_name+(pr.organisation?" — "+pr.organisation:"")));promoterWrap.append(l);promoterChecks.push(c);
    });
    p.append(el("label","","INVITED PROMOTERS (REQUIRED FOR SELECTED OR PRIVATE)"),promoterWrap);
    const msg=el("p","z43-market-status");p.append(msg);
    const save=button(existing?"UPDATE FIGHTER LISTING":"PUBLISH FIGHTER LISTING",async()=>{
      save.disabled=true;msg.textContent="Saving listing...";
      try{
        const selected_promoter_ids=promoterChecks.filter(c=>c.checked).map(c=>c.value);
        const result=await marketApi("/api/manager/market/listings",{method:"POST",body:JSON.stringify({fighter_id:f.id,visibility:vis.value,selected_promoter_ids,preferred_division:division.value,preferred_rounds:rounds.value,availability_from:from.value,availability_to:to.value,location_preference:location.value,travel_available:travel.checked,public_note:note.value,private_minimum_purse:purse.value})});
        msg.textContent=result.message||"Listing saved.";await renderManager(root);
      }catch(e){msg.textContent=e.message;save.disabled=false;}
    });
    p.append(save);
    if(existing){
      const action=el("div","z43-market-actions");
      action.append(button(f.listing_status==="active"?"PAUSE LISTING":"REACTIVATE LISTING",async()=>{
        try{await marketApi("/api/manager/market/listings/"+encodeURIComponent(f.listing_id),{method:"PATCH",body:JSON.stringify({status:f.listing_status==="active"?"paused":"active"})});await renderManager(root);}catch(e){msg.textContent=e.message;}
      },true));
      action.append(button("WITHDRAW",async()=>{
        if(!confirm("Withdraw this Fighter Market listing?"))return;
        try{await marketApi("/api/manager/market/listings/"+encodeURIComponent(f.listing_id),{method:"PATCH",body:JSON.stringify({status:"withdrawn"})});await renderManager(root);}catch(e){msg.textContent=e.message;}
      },true));
      p.append(action,el("span","z43-market-badge",String(f.listing_status||"active").toUpperCase()));
    }
    root.append(p);
  }
  function renderManagerOffers(root,offers,appRoot){
    if(!offers.length){root.append(el("p","z43-market-muted","No fight proposals have been received yet."));return;}
    offers.forEach(o=>{
      const c=el("article","z43-market-offer");
      c.append(el("strong","",o.fighter_name+" — "+(o.promoter_name||"Promoter")));
      c.append(el("p","z43-market-muted",["Opponent: "+(o.proposed_opponent||"Not specified"),"Division: "+(o.proposed_division||"—"),"Rounds: "+(o.proposed_rounds||"—"),"Date: "+(o.proposed_date||"—"),"Venue: "+(o.proposed_venue||"—"),"Purse: "+(o.proposed_purse==null?"Not specified":"R "+o.proposed_purse),"Travel: "+(o.travel_terms||"—"),"Status: "+o.status].join("\n")));
      if(o.message)c.append(el("p","z43-market-muted","Promoter message: "+o.message));
      const response=field(c,"YOUR RESPONSE / COUNTEROFFER — EDITABLE","textarea",o.manager_response||"");
      const actions=el("div","z43-market-actions");
      actions.append(button("SAVE RESPONSE",async()=>{
        try{await marketApi("/api/manager/market/offers/"+encodeURIComponent(o.id),{method:"PATCH",body:JSON.stringify({manager_response:response.value})});status(c,"Your response has been saved.");}
        catch(e){status(c,e.message);}
      },true));
      actions.append(button("CLEAR RESPONSE",async()=>{
        if(!confirm("Clear your response to this proposal?"))return;
        try{await marketApi("/api/manager/market/offers/"+encodeURIComponent(o.id),{method:"PATCH",body:JSON.stringify({manager_response:""})});response.value="";status(c,"Your response has been cleared.");}
        catch(e){status(c,e.message);}
      },true));
      [["ACCEPT","accepted"],["DECLINE","declined"],["COUNTER","countered"]].forEach(([label,state])=>actions.append(button(label,async()=>{
        try{await marketApi("/api/manager/market/offers/"+encodeURIComponent(o.id),{method:"PATCH",body:JSON.stringify({status:state,manager_response:response.value})});await renderManager(appRoot);}catch(e){status(c,e.message);}
      },state!=="accepted")));
      actions.append(button("DELETE PROPOSAL",async()=>{
        if(!confirm("Delete this incoming promoter proposal from your Manager Control Room? This cannot be undone."))return;
        try{await marketApi("/api/manager/market/offers/"+encodeURIComponent(o.id),{method:"DELETE"});await renderManager(appRoot);}
        catch(e){status(c,e.message);}
      },true));
      c.append(actions);root.append(c);
    });
  }
  async function renderPromoter(root){
    root.innerHTML="";const shell=el("div","z43-market");root.append(shell);
    shell.append(button("← FIGHTER MARKET HOME",()=>renderLanding(root),true));
    try{
      const {data,error}=await supabaseClient.auth.getSession();if(error)throw error;
      if(!data.session){marketPasskeyGate(shell,"PROMOTER",()=>renderPromoter(root));return;}
      const access=await marketApi("/api/matchmaker/access");
      if(!access.application){renderPromoterApplication(shell);return;}
      if(access.application.status!=="approved"){
        const p=panel(shell,"PROMOTER APPLICATION — "+String(access.application.status).toUpperCase(),"Your promoter application is awaiting ZERO43 administrator review. Listings and offers remain locked until approval.");
        p.append(button("CHECK APPROVAL STATUS",()=>renderPromoter(root)));return;
      }
      if(!String(access.application.role_title||"").toLowerCase().includes("promot")){
        panel(shell,"PROMOTER ROLE REQUIRED","This approved account is registered as a matchmaker, not a promoter. Ask ZERO43 Admin to update the account role before using Fighter Market.");return;
      }
      if(!marketHasPasskeySession(data.session)){marketPasskeyGate(shell,"PROMOTER",()=>renderPromoter(root));return;}
      const [listings,offers]=await Promise.all([marketApi("/api/promoter/market/listings"),marketApi("/api/promoter/market/offers")]);
      const browse=panel(shell,"AVAILABLE FIGHTERS","Only listings whose visibility settings include your approved promoter account appear here.");
      const grid=el("div","z43-market-grid");browse.append(grid);
      if(!listings.data.length)grid.append(el("p","z43-market-muted","No fighters are currently available to your promoter account."));
      listings.data.forEach(f=>renderPromoterFighter(grid,f));
      const myOffers=panel(shell,"YOUR FIGHT PROPOSALS","Track proposals you have sent and manager responses.");
      renderPromoterOffers(myOffers,offers.data||[]);
    }catch(e){
      const p=panel(shell,"PROMOTER ACCESS",e.message);
      if(/sign in/i.test(e.message))authPanel(shell,"PROMOTER",()=>renderPromoter(root));
      else p.append(button("RETRY",()=>renderPromoter(root)));
    }
  }
  function renderPromoterApplication(root){
    const p=panel(root,"APPLY FOR PROMOTER ACCESS","Use this application for a promoter account. ZERO43 Admin reviews the role before market access is granted.");
    const name=field(p,"FULL NAME"),org=field(p,"PROMOTION / ORGANISATION"),phone=field(p,"CONTACT NUMBER","tel"),reason=field(p,"PROMOTIONAL EXPERIENCE / EVENTS","textarea");
    const msg=el("p","z43-market-status");p.append(button("SUBMIT PROMOTER APPLICATION",async()=>{
      try{await marketApi("/api/matchmaker/apply",{method:"POST",body:JSON.stringify({full_name:name.value.trim(),organisation:org.value.trim(),role_title:"Promoter",contact_number:phone.value.trim(),reason:reason.value.trim()})});msg.textContent="Promoter application submitted for ZERO43 review.";}catch(e){msg.textContent=e.message;}
    }),msg);
  }
  function renderPromoterFighter(root,f){
    const p=el("article","z43-market-panel"),top=el("div","z43-market-fighter"),img=el("img","z43-market-photo");
    img.src=f.photo_url||"";img.alt=f.full_name;img.onerror=()=>{img.style.visibility="hidden";};
    const details=document.createElement("div");details.append(el("h3","",f.full_name+(f.ring_name?" — "+f.ring_name:"")));
    details.append(el("p","z43-market-record",(f.wins||0)+" W  ·  "+(f.losses||0)+" L  ·  "+(f.draws||0)+" D  ·  "+(f.ko_wins||0)+" KO"));
    details.append(el("p","z43-market-meta",[f.gender,f.weight_division,f.location].filter(Boolean).join(" · ")));
    top.append(img,details);p.append(top);
    p.append(el("span","z43-market-badge",f.visibility==="open"?"OPEN TO APPROVED PROMOTERS":f.visibility==="selected"?"SELECTED PROMOTERS":"INVITATION ONLY"));
    p.append(el("p","z43-market-meta",["Preferred division: "+(f.preferred_division||"—"),"Rounds: "+(f.preferred_rounds||"—"),"Availability: "+(f.availability_from||"Flexible")+" to "+(f.availability_to||"Flexible"),"Location: "+(f.location_preference||f.location||"Not specified"),"Travel: "+(f.travel_available?"Available":"To be discussed"),"Manager: "+(f.manager_name||"ZERO43 verified manager")].join("\n")));
    if(f.public_note)p.append(el("p","z43-market-muted",f.public_note));
    const form=el("div","z43-market-panel");form.style.display="none";
    const opponent=field(form,"PROPOSED OPPONENT / MATCHUP"),division=field(form,"PROPOSED WEIGHT","text",f.preferred_division||f.weight_division||""),rounds=field(form,"ROUNDS","text",f.preferred_rounds||""),date=field(form,"PROPOSED DATE","date"),venue=field(form,"VENUE"),purse=field(form,"PROPOSED PURSE (R)","number"),travel=field(form,"TRAVEL / ACCOMMODATION TERMS","textarea"),message=field(form,"MESSAGE TO MANAGER","textarea");
    const msg=el("p","z43-market-status");
    form.append(button("SEND FIGHT PROPOSAL",async()=>{
      try{await marketApi("/api/promoter/market/offers",{method:"POST",body:JSON.stringify({listing_id:f.listing_id,proposed_opponent:opponent.value,proposed_division:division.value,proposed_rounds:rounds.value,proposed_date:date.value,proposed_venue:venue.value,proposed_purse:purse.value,travel_terms:travel.value,message:message.value})});msg.textContent="Proposal sent to the manager.";form.style.display="none";}catch(e){msg.textContent=e.message;}
    }),msg);
    p.append(button("MAKE FIGHT PROPOSAL",()=>{form.style.display=form.style.display==="none"?"block":"none";},true),form);root.append(p);
  }
  function renderPromoterOffers(root,offers){
    if(!offers.length){root.append(el("p","z43-market-muted","You have not submitted any fight proposals yet."));return;}
    offers.forEach(o=>{
      const c=el("article","z43-market-offer");c.append(el("strong","",o.fighter_name+" — "+String(o.status).toUpperCase()));
      c.append(el("p","z43-market-muted",["Opponent: "+(o.proposed_opponent||"—"),"Division: "+(o.proposed_division||"—"),"Rounds: "+(o.proposed_rounds||"—"),"Date: "+(o.proposed_date||"—"),"Venue: "+(o.proposed_venue||"—"),"Purse: "+(o.proposed_purse==null?"—":"R "+o.proposed_purse)].join("\n")));
      if(o.manager_response)c.append(el("p","z43-market-muted","Manager response: "+o.manager_response));root.append(c);
    });
  }
  async function loadAdminLinks(root){
    try{
      const r=await marketApi("/api/admin/network/manager-fighter-links");
      const managers=r.managers||[],fighters=r.fighters||[];
      const m=document.createElement("select"),f=document.createElement("select");
      m.append(new Option("Select approved manager",""));managers.forEach(x=>m.append(new Option(x.full_name+" — "+x.email,x.id)));
      f.append(new Option("Select National Boxer Vault fighter",""));fighters.forEach(x=>f.append(new Option(x.full_name+(x.ring_name?" — "+x.ring_name:"")+" · "+(x.weight_division||""),x.id)));
      const msg=el("p","z43-market-status");
      root.append(el("label","","APPROVED MANAGER"),m,el("label","","NATIONAL BOXER VAULT FIGHTER"),f);
      root.append(button("APPROVE MANAGER ↔ BOXER LINK",async()=>{
        try{const result=await marketApi("/api/admin/network/manager-fighter-links",{method:"POST",body:JSON.stringify({manager_access_id:m.value,fighter_id:f.value})});msg.textContent=result.message;await renderLanding(document.getElementById("networkResults"));}catch(e){msg.textContent=e.message;}
      }),msg);
      const list=el("div","");root.append(list);
      (r.data||[]).forEach(x=>{
        const line=el("div","z43-market-offer");
        line.append(el("strong","",x.manager_name+" ↔ "+x.fighter_name),el("p","z43-market-muted",x.status.toUpperCase()+" · "+(x.ring_name||x.weight_division||"")));
        if(x.status==="approved")line.append(button("REVOKE LINK",async()=>{
          if(!confirm("Revoke this manager-boxer link and withdraw its Fighter Market listing?"))return;
          try{await marketApi("/api/admin/network/manager-fighter-links/"+encodeURIComponent(x.id),{method:"DELETE"});await loadAdminLinks(root);}catch(e){msg.textContent=e.message;}
        },true));
        list.append(line);
      });
    }catch(e){root.append(el("p","z43-market-status",e.message));}
  }
  window.loadZero43FighterMarket=function(){
    const root=document.getElementById("networkResults");if(!root)return;renderLanding(root);
  };
})();
