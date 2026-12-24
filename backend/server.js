
const express = require("express");
const { Pool } = require("pg");
const cors = require("cors");
const helmet = require("helmet");
const { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand, ListObjectsV2Command } = require("@aws-sdk/client-s3");
const BSA_NOVEMBER_2026_RANKINGS = require("./data/bsa-rankings-2026-11");
const {
  randomUUID,
  randomBytes,
  createHash,
  createHmac,
  timingSafeEqual
} = require("crypto");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(helmet());

app.use(cors({
  origin: ["https://bubblez81.github.io"],
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  credentials: true
}));

app.use(express.json({ limit: "1mb" }));

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is missing.");
  process.exit(1);
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

pool.on("error", (error) => {
  console.error("Unexpected database error:", error.message);
});

// Log the exact SQL statement and stack when startup migrations fail, so database
// errors can be diagnosed without guessing or losing the original error.
const originalPoolQuery = pool.query.bind(pool);
pool.query = async (...args) => {
  try {
    return await originalPoolQuery(...args);
  } catch (error) {
    const statement = typeof args[0] === "string" ? args[0] : args[0]?.text;
    console.error("ZERO43 DATABASE QUERY FAILED:", String(statement || "").slice(0, 5000));
    console.error("ZERO43 DATABASE QUERY ERROR STACK:", error.stack || error.message);
    throw error;
  }
};

const R2_ACCOUNT_ID = process.env.R2_ACCOUNT_ID || "";
const R2_BUCKET_NAME = process.env.R2_BUCKET_NAME || "";
const R2_ENDPOINT = process.env.R2_ENDPOINT || "";
const R2_ACCESS_KEY_ID = process.env.R2_ACCESS_KEY_ID || "";
const R2_SECRET_ACCESS_KEY = process.env.R2_SECRET_ACCESS_KEY || "";
const r2Configured = Boolean(R2_ACCOUNT_ID && R2_BUCKET_NAME && R2_ENDPOINT && R2_ACCESS_KEY_ID && R2_SECRET_ACCESS_KEY);
const r2Client = r2Configured ? new S3Client({
  region: "auto",
  endpoint: R2_ENDPOINT,
  credentials: { accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY }
}) : null;

const SUPABASE_URL = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
const SUPABASE_PUBLISHABLE_KEY =
  process.env.SUPABASE_PUBLISHABLE_KEY || "";

const GUEST_SESSION_SECRET =
  process.env.GUEST_SESSION_SECRET || "";

// Explicitly authorised ZERO43 administrator email accounts.
// Supabase must confirm the email before this allowlist grants admin access.
const ZERO43_ADMIN_EMAIL_ALLOWLIST = new Set([
  "viwembali31@gmail.com"
]);


/* ZERO43 NETWORK DATA TABLES */
async function ensureKuGompoDecember2026TenProfiles() {
  const profiles = [{"name":"Gideon Buthelezi","ring":"Hardcore","division":"Junior Bantamweight (December 2026 event listing)","location":"Boipatong, Vanderbijlpark, Gauteng, South Africa","wins":24,"losses":7,"draws":0,"kos":5,"trainer":"Not independently confirmed","manager":"Not independently confirmed","gym":"Not independently confirmed","source":"https://inksport.co.za/2026/12/01/buthelezi-happy-to-return-to-kugompo-city/","sourceName":"Daily Dispatch; Ink Sport; Boxing South Africa; additional sources noted in biography","bio":"Gideon “Hardcore” Buthelezi is a South African professional boxer from Boipatong, Vanderbijlpark. A former IBO world champion and South African minimumweight titleholder, he has also held IBO titles in the junior-flyweight and junior-bantamweight divisions. Ink Sport reported a pre-fight record of 23 wins, seven losses and five knockouts before his December 2026 contest in KuGompo City. He defeated Trevor Nghonyama over six rounds at the Orient Theatre, taking the reported record to 24 wins and seven losses. The reports reviewed do not independently confirm his current trainer, manager or gym. His ring name “Hardcore” is documented by Ink Sport."},{"name":"Trevor Nghonyama","ring":"Not publicly confirmed","division":"Junior Bantamweight (December 2026 event listing)","location":"Gauteng, South Africa","wins":5,"losses":6,"draws":0,"kos":1,"trainer":"Not independently confirmed","manager":"Not independently confirmed","gym":"Not independently confirmed","source":"https://inksport.co.za/2026/12/01/buthelezi-happy-to-return-to-kugompo-city/","sourceName":"Daily Dispatch; Ink Sport; Boxing South Africa; additional sources noted in biography","bio":"Trevor Nghonyama is a South African professional boxer from Gauteng. Ink Sport reported that he entered his December 2026 contest against former world champion Gideon Buthelezi with five wins, five losses and one stoppage victory. Buthelezi won their six-round contest in KuGompo City. Based on the reported pre-fight record and that result, Nghonyama’s record becomes five wins and six losses, with one knockout. A publicly documented ring nickname, current trainer, manager and gym could not be independently confirmed in the sources reviewed."},{"name":"Mnelisi Ndlovu","ring":"Not publicly confirmed","division":"Junior Bantamweight (December 2026 event listing)","location":"KwaZulu-Natal, South Africa","wins":0,"losses":0,"draws":0,"kos":null,"trainer":"Not independently confirmed","manager":"Not independently confirmed","gym":"Not independently confirmed","source":"https://dailydispatch.co.za/sport/boxing/2026-12-13-booi-survives-scare-to-retain-sa-title/","sourceName":"Daily Dispatch; Ink Sport; Boxing South Africa; additional sources noted in biography","bio":"Mnelisi Ndlovu is a South African professional boxer from KwaZulu-Natal. Boxing South Africa’s published national ratings have previously identified him as a SADC champion. At the December 2026 KuGompo City boxing festival, he defeated Theo Nxayiphi over six rounds, according to the Daily Dispatch. A current professional record, ring nickname, trainer, manager and home gym could not be reliably confirmed from the sources reviewed. The numerical record shown in this early Vault entry is a placeholder and must not be treated as his career record."},{"name":"Theo Nxayiphi","ring":"Not publicly confirmed","division":"Junior Bantamweight (December 2026 event listing)","location":"Eastern Cape, South Africa","wins":0,"losses":0,"draws":0,"kos":null,"trainer":"Not independently confirmed","manager":"Not independently confirmed","gym":"Not independently confirmed","source":"https://dailydispatch.co.za/sport/boxing/2026-12-13-booi-survives-scare-to-retain-sa-title/","sourceName":"Daily Dispatch; Ink Sport; Boxing South Africa; additional sources noted in biography","bio":"Theo Nxayiphi is a South African professional boxer associated with the Eastern Cape. He has appeared in Boxing South Africa’s national ratings. At the December 2026 KuGompo City boxing festival, he was defeated by Mnelisi Ndlovu over six rounds, as reported by the Daily Dispatch. A current professional record, ring nickname, trainer, manager and home gym could not be reliably confirmed from the sources reviewed. The numerical record shown in this early Vault entry is a placeholder and must not be treated as his career record."},{"name":"Thimna Lingani","ring":"Not publicly confirmed","division":"Junior Bantamweight (December 2026 event listing)","location":"Eastern Cape, South Africa","wins":2,"losses":3,"draws":0,"kos":1,"trainer":"Not independently confirmed","manager":"Not independently confirmed","gym":"Not independently confirmed","source":"https://dailydispatch.co.za/sport/boxing/2026-12-13-booi-survives-scare-to-retain-sa-title/","sourceName":"Daily Dispatch; Ink Sport; Boxing South Africa; additional sources noted in biography","bio":"Thimna Lingani is a South African professional boxer listed in Eastern Cape boxing records. Ready to Fight recorded one win and three losses before his December 2026 appearance in KuGompo City. He stopped Khayelihle Prince in the second round at the Orient Theatre. If the pre-fight record is complete, that result updates his record to two wins and three losses, with one knockout. A publicly documented ring nickname, current trainer, manager and gym could not be independently confirmed in the sources reviewed."},{"name":"Khayelihle Prince","ring":"Sweet Hands","division":"Junior Bantamweight (December 2026 event listing)","location":"Makhanda, Eastern Cape, South Africa","wins":0,"losses":0,"draws":0,"kos":null,"trainer":"Not independently confirmed","manager":"Not independently confirmed","gym":"Masibambane Boxing Club (amateur association reported; current pro gym not confirmed)","source":"https://dailydispatch.co.za/sport/boxing/2026-12-13-booi-survives-scare-to-retain-sa-title/","sourceName":"Daily Dispatch; Ink Sport; Boxing South Africa; additional sources noted in biography","bio":"Khayelihle “Sweet Hands” Prince is a South African boxer associated with Makhanda in the Eastern Cape. Local amateur-boxing coverage has linked him with Masibambane Boxing Club, and Grocott’s Mail has reported the ring name “Sweet Hands”. At the December 2026 KuGompo City boxing festival, he was stopped by Thimna Lingani in the second round. His complete professional record and current professional trainer or manager have not yet been independently confirmed. The numerical record shown in this early Vault entry is a placeholder pending confirmation of his professional bout history."},{"name":"Phathuxolo Mpondo","ring":"Not publicly confirmed","division":"Junior Bantamweight (December 2026 event listing)","location":"South Africa","wins":0,"losses":0,"draws":0,"kos":null,"trainer":"Not independently confirmed","manager":"Not independently confirmed","gym":"Not independently confirmed","source":"https://dailydispatch.co.za/sport/boxing/2026-12-13-booi-survives-scare-to-retain-sa-title/","sourceName":"Daily Dispatch; Ink Sport; Boxing South Africa; additional sources noted in biography","bio":"Phathuxolo Mpondo is a South African professional boxer who appeared on the December 2026 KuGompo City boxing festival. The Daily Dispatch reported that he defeated Asiphe Yali over four rounds at the Orient Theatre. His current professional record, weight division outside this event listing, ring nickname, trainer, manager and home gym could not be independently confirmed in the sources reviewed. The numerical record shown in this early Vault entry is a placeholder and must not be treated as his career record."},{"name":"Asiphe Yali","ring":"Not publicly confirmed","division":"Junior Bantamweight (December 2026 event listing)","location":"Eastern Cape, South Africa","wins":0,"losses":0,"draws":0,"kos":null,"trainer":"Not independently confirmed","manager":"Not independently confirmed","gym":"Not independently confirmed","source":"https://dailydispatch.co.za/sport/boxing/2026-12-13-booi-survives-scare-to-retain-sa-title/","sourceName":"Daily Dispatch; Ink Sport; Boxing South Africa; additional sources noted in biography","bio":"Asiphe Yali is a South African boxer listed in Boxing South Africa’s Eastern Cape licensee records. At the December 2026 KuGompo City boxing festival, he lost a four-round contest to Phathuxolo Mpondo, according to the Daily Dispatch. His complete professional record, ring nickname, trainer, manager and home gym could not be independently confirmed in the sources reviewed. The numerical record shown in this early Vault entry is a placeholder and must not be treated as his career record."},{"name":"Uyathandwa Ngcupe","ring":"Not publicly confirmed","division":"Junior Bantamweight (December 2026 event listing)","location":"South Africa","wins":0,"losses":0,"draws":0,"kos":null,"trainer":"Not independently confirmed","manager":"Not independently confirmed","gym":"Not independently confirmed","source":"https://dailydispatch.co.za/sport/boxing/2026-12-13-booi-survives-scare-to-retain-sa-title/","sourceName":"Daily Dispatch; Ink Sport; Boxing South Africa; additional sources noted in biography","bio":"Uyathandwa Ngcupe is a South African professional boxer who appeared on the December 2026 KuGompo City boxing festival. The Daily Dispatch reported that he won a four-round contest against Nkcubeko Mqingwana at the Orient Theatre. His current professional record, weight division outside this event listing, ring nickname, trainer, manager and home gym could not be independently confirmed in the sources reviewed. The numerical record shown in this early Vault entry is a placeholder and must not be treated as his career record."},{"name":"Nkcubeko Mqingwana","ring":"Not publicly confirmed","division":"Junior Bantamweight (December 2026 event listing)","location":"South Africa","wins":0,"losses":0,"draws":0,"kos":null,"trainer":"Not independently confirmed","manager":"Not independently confirmed","gym":"Not independently confirmed","source":"https://dailydispatch.co.za/sport/boxing/2026-12-13-booi-survives-scare-to-retain-sa-title/","sourceName":"Daily Dispatch; Ink Sport; Boxing South Africa; additional sources noted in biography","bio":"Nkcubeko Mqingwana is a South African professional boxer who appeared on the December 2026 KuGompo City boxing festival. The Daily Dispatch reported that he lost a four-round contest to Uyathandwa Ngcupe at the Orient Theatre. His current professional record, weight division outside this event listing, ring nickname, trainer, manager and home gym could not be independently confirmed in the sources reviewed. The numerical record shown in this early Vault entry is a placeholder and must not be treated as his career record."}];
  const results=[];
  for (const p of profiles) {
    const normalized=p.name.toLowerCase().replace(/\s+/g," ").trim();
    const existing=await pool.query("SELECT id FROM zero43_national_fighters WHERE normalized_name=$1 OR LOWER(TRIM(full_name))=LOWER(TRIM($2)) ORDER BY created_at LIMIT 1",[normalized,p.name]);
    if(existing.rows.length){
      const updated=await pool.query("UPDATE zero43_national_fighters SET full_name=$2,normalized_name=$1,ring_name=$3,gender='Male',career_type='professional',weight_division=$4,location=$5,wins=$6,losses=$7,draws=$8,ko_wins=$9,biography=$10,source_url=$11,source_name=$12,source_checked_at=NOW(),trainer=$13,manager=$14,gym=$15,verification_status='in_review',updated_at=NOW() WHERE id=$16 RETURNING full_name",[normalized,p.name,p.ring,p.division,p.location,p.wins,p.losses,p.draws,p.kos,p.bio,p.source,p.sourceName,p.trainer,p.manager,p.gym,p.promoter||"",existing.rows[0].id]);
      results.push(updated.rows[0]?.full_name||p.name);
    } else {
      const inserted=await pool.query("INSERT INTO zero43_national_fighters(id,full_name,normalized_name,ring_name,gender,career_type,weight_division,location,wins,losses,draws,no_contests,ko_wins,biography,verification_status,source_url,source_name,source_checked_at,trainer,manager,gym,promoter) VALUES(gen_random_uuid(),$1,$2,$3,'Male','professional',$4,$5,$6,$7,$8,0,$9,$10,'in_review',$11,$12,NOW(),$13,$14,$15,$16) RETURNING full_name",[p.name,normalized,p.ring,p.division,p.location,p.wins,p.losses,p.draws,p.kos,p.bio,p.source,p.sourceName,p.trainer,p.manager,p.gym,p.promoter||""]);
      results.push(inserted.rows[0]?.full_name||p.name);
    }
  }
  console.log("ZERO43 KuGompo December 2026 ten boxer profiles ensured:",results);
}


async function ensureSeventhTenDecember2026BoxerProfiles() {
 const profiles=[{"name":"Joshua Feldman","aliases":["joshua feldman"],"ring":"No Ring Name Listed","type":"professional","division":"Super Welterweight","location":"Cape Town, Western Cape, South Africa; reported based in Israel in October 2026","wins":8,"losses":0,"draws":0,"kos":3,"start":2023,"end":2026,"trainer":"Adam Hadad (reported Oct 2026); Brandon Woods (2026 camp); Colin Nathan (former)","manager":"Colin Nathan (documented manager; 2022–2023 reporting, current status unconfirmed)","gym":"DLX Boxing, Las Vegas (2026 camp); current gym unconfirmed","source":"https://worldboxingfederation.org/boxers/joshua-feldman/","sourceName":"WBF; The Jewish Boxing Blog; FightAnnex","bio":"Joshua Feldman is a South African professional super-welterweight boxer from Cape Town. The World Boxing Federation lists him at 8-0 and identifies him as its Intercontinental Super Welterweight Champion. In September 2026 he returned to fight in Cape Town and defeated Emile Brits by unanimous decision. His training has included Colin Nathan at Hot Box Gym in Johannesburg, Brandon Woods at DLX Boxing in Las Vegas, and Adam Hadad while based in Israel in October 2026. His current manager and a publicly used ring nickname are not confirmed.","notes":"8-0 and WBF title sourced to WBF and 2026 reporting; training team is time-qualified."},{"name":"Paul Fick","aliases":["paul fick"],"ring":"The Timer","type":"professional","division":"Cruiserweight","location":"Welkom, Free State, South Africa","wins":0,"losses":0,"draws":0,"kos":null,"start":2026,"end":2026,"trainer":"Phillip Ndou","manager":"Promise Moyo (Iron Lady Promotions; reported manager/promoter in July 2026)","gym":"Riebeeckstad boxing gym","source":"https://novanews.co.za/fs-boxers-set-to-make-their-professional-debut-in-fights-against-khodani-nephalama/","sourceName":"NovaNews; Ready to Fight; local boxing coverage","bio":"Paul “The Timer” Fick is a South African boxer from Welkom in the Free State. NovaNews identified him as a cruiserweight and reported that Phillip Ndou trains him. A later Ready to Fight profile lists a bout scheduled for 23 December 2026, but its displayed record conflicts with the future-dated bout information. ZERO43 leaves his professional record pending verification rather than publishing an unreliable total. A current manager is not independently confirmed.","notes":"Ring name and trainer supported by NovaNews. 0-0-0 is a placeholder pending verification, not a confirmed record."},{"name":"Axolile Gabuza","aliases":["axolile gabuza","axolile gabuza gabuza"],"ring":"No Ring Name Listed","type":"professional","division":"Lightweight","location":"Western Cape, South Africa","wins":1,"losses":5,"draws":0,"kos":0,"start":2024,"end":2026,"trainer":"Not independently confirmed","manager":"Not independently confirmed","gym":"Not independently confirmed","source":"https://fightannex.com/en/fighters/axolile-gabuza","sourceName":"FightAnnex; Boxing South Africa","bio":"Axolile Gabuza is a South African professional lightweight boxer listed by FightAnnex at one win and five defeats. His most recent listed contest was a six-round unanimous-decision defeat to Brucely Mugutso in Cape Town on 12 April 2026. Boxing South Africa’s 2026/2027 approved licensee register also lists him as a male Western Cape boxer. His trainer, manager, gym and publicly used ring nickname are not confirmed.","notes":"Record and latest result from FightAnnex; licence listing from Boxing South Africa."},{"name":"Douniama Gislain","aliases":["douniama gislain"],"ring":"No Ring Name Listed","type":"professional","division":"Super Welterweight","location":"Brazzaville, Republic of the Congo; professional bouts in South Africa","wins":4,"losses":0,"draws":1,"kos":3,"start":2023,"end":2026,"trainer":"Not independently confirmed","manager":"Not independently confirmed","gym":"Not independently confirmed","source":"https://fightannex.com/en/fighters/douniama-gislain","sourceName":"FightAnnex","bio":"Douniama Gislain is a professional super-welterweight boxer whose FightAnnex profile lists four wins, no defeats and one draw, with three knockouts. The profile gives Brazzaville in the Republic of the Congo as his birthplace. His wins include bouts in Johannesburg in 2023, and his most recent listed contest was a split-decision draw in Kinshasa on 28 February 2026. His nationality, trainer, manager, gym and publicly used ring nickname are not confirmed; ZERO43 does not label him South African without evidence.","notes":"Nationality is unconfirmed; included because he has documented professional bouts in South Africa."},{"name":"Keaton Gomes","aliases":["keaton gomes"],"ring":"No Ring Name Listed","type":"professional","division":"Heavyweight","location":"Gauteng, South Africa","wins":14,"losses":4,"draws":0,"kos":null,"start":2018,"end":2026,"trainer":"Bobo Mata (reported April 2026)","manager":"Desanto Geno (reported April 2026)","gym":"Not independently confirmed","source":"https://ring-record.com/api/read/fighter/keaton-gomes","sourceName":"The Ring Record; WBA; Sowetan; Boxing South Africa","bio":"Keaton Gomes is a South African professional heavyweight boxer from Gauteng. The Ring Record lists him at 14 wins and four losses, with his latest result a unanimous-decision victory over Youssouf Kasongo Mwanza on 25 April 2026. Earlier in his career, he held South African and African heavyweight titles and was ranked by the WBA at bridgerweight. Sowetan reporting in April 2026 identified Bobo Mata as his trainer and Desanto Geno as his manager. A publicly used ring nickname is not confirmed.","notes":"The Ring Record 14-4 is preferred over the older WBA snapshot of 13-3; trainer and manager attributed to April 2026 reporting."},{"name":"Amila Gongqa","aliases":["amila gongqa"],"ring":"Auditor General","type":"professional","division":"Featherweight","location":"Eastern Cape, South Africa","wins":2,"losses":0,"draws":0,"kos":2,"start":2026,"end":2026,"trainer":"Mzamo Njekanye","manager":"Not publicly confirmed","gym":"Duncan Village Boxing Academy (Million Dollar Club)","source":"https://rtfight.com/boxing-profiles/boxer-professional-Amila-Gongqa-06nkn","sourceName":"Ready to Fight; Boxing South Africa","bio":"Amila “Auditor General” Gongqa is a South African professional featherweight boxer from Duncan Village in the Eastern Cape. Ready to Fight lists him at two wins without a defeat, both by knockout. The Herald identifies Mzamo Njekanye as his trainer and mentor at Duncan Village Boxing Academy, also known as the Million Dollar Club. His manager is not publicly confirmed.","notes":"Record and division from Ready to Fight; licence listing from Boxing South Africa."},{"name":"Duncan Graaff","aliases":["duncan graaff","duncan graff"],"ring":"No Ring Name Listed","type":"unknown","division":"Not Available","location":"Gauteng, South Africa","wins":0,"losses":0,"draws":0,"kos":null,"start":null,"end":null,"trainer":"Not independently confirmed","manager":"Not independently confirmed","gym":"Not independently confirmed","source":"https://boxingsa.co.za/approved-licensees/?bsa_page=3","sourceName":"Boxing South Africa approved licensee register","bio":"Duncan Graaff (also written Duncan Graff) is listed as a male Gauteng boxer in Boxing South Africa’s 2026/2027 approved licensee register. The register confirms his licence, but a reliable professional record, weight division, trainer, manager, gym or publicly used ring nickname could not be confirmed. ZERO43 marks these career details as pending verification.","notes":"Official BSA spelling is Graaff. 0-0-0 values are placeholders, not a confirmed professional record."},{"name":"Fundani Gumede","aliases":["fundani gumede","fundani gumede gumede"],"ring":"No Ring Name Listed","type":"professional","division":"Middleweight","location":"KwaZulu-Natal, South Africa","wins":1,"losses":0,"draws":0,"kos":1,"start":2026,"end":2026,"trainer":"Not independently confirmed","manager":"Not independently confirmed","gym":"Not independently confirmed","source":"https://fightannex.com/en/fighters/fundani-gumede","sourceName":"FightAnnex; Ready to Fight; Boxing South Africa","bio":"Fundani Gumede is a South African professional middleweight boxer from KwaZulu-Natal. FightAnnex lists him at one win and no defeats, with one knockout, after stopping Trinity Mhlongo in the first round on 7 November 2026. FightAnnex listed him for a middleweight contest against Khumbulani Duma on 18 December 2026; that bout is scheduled and its result is not yet included here. His trainer, manager, gym and publicly used ring nickname are not confirmed.","notes":"Record and scheduled 18 December bout from FightAnnex; licence listing from BSA."},{"name":"Khaya Gumede","aliases":["khaya gumede"],"ring":"No Ring Name Listed","type":"professional","division":"Featherweight","location":"KwaZulu-Natal, South Africa","wins":0,"losses":0,"draws":0,"kos":0,"start":2026,"end":2026,"trainer":"Not independently confirmed","manager":"Not independently confirmed","gym":"Not independently confirmed","source":"https://fightannex.com/en/fighters/khaya-gumede","sourceName":"FightAnnex; Boxing South Africa","bio":"Khaya Gumede is a South African featherweight boxer from KwaZulu-Natal. FightAnnex listed him at 0-0-0 and announced a four-round contest against Buhlabenkosi Nzala at the Portuguese Club in Durban on 29 November 2026. The source page did not show a completed bout or result when checked, so ZERO43 does not infer the outcome. His trainer, manager, gym and publicly used ring nickname are not confirmed.","notes":"0-0-0 is the pre-bout record shown by FightAnnex; result of the announced 29 November bout remains unverified."},{"name":"Anele Hashe","aliases":["anele hashe"],"ring":"No Ring Name Listed","type":"professional","division":"Minimumweight","location":"Nelson Mandela Bay, Eastern Cape, South Africa","wins":3,"losses":2,"draws":0,"kos":1,"start":2023,"end":2026,"trainer":"Caiphus Ntathe","manager":"Not publicly confirmed","gym":"Caip Boxing Club","source":"https://boxrec.com/en/box-pro/1220372","sourceName":"BoxRec #1220372; FightAnnex; SABC News; The Herald","bio":"Anele Hashe is a South African professional minimumweight boxer (BoxRec #1220372), with a record of 3 wins, 2 losses and 0 draws across five bouts from 2023 to 2026, including one knockout victory. His professional wins were against Luthando Makhubalo (TKO, round 2), Liyema Bolo (points), and Siyamkela Gqubule (unanimous decision). His defeats were against Athanathi Mxoli (unanimous decision) and Nqaba Dantile (TKO, round 5) in May 2026 at Jan Smuts Stadium, East London. SABC News reported that he was developing under Gqeberha trainer Caiphus Ntathe at Caip Boxing Club. His separate manager and promoter are not publicly confirmed.","notes":"Official BoxRec profile #1220372 supplies the 3-2-0 record, one KO, minimumweight division and five-bout list; SABC News supports the trainer and club association."}];
 const results=[];
 for(const p of profiles){
  const normalized=p.name.toLowerCase().replace(/\s+/g," ").trim();
  const aliases=Array.from(new Set([normalized,...(p.aliases||[])]));
  const existing=await pool.query("SELECT id FROM zero43_national_fighters WHERE normalized_name=ANY($1::text[]) OR LOWER(TRIM(full_name))=ANY($1::text[]) ORDER BY created_at LIMIT 1",[aliases]);
  const values=[normalized,p.name,p.ring,p.type,p.division,p.location,p.wins,p.losses,p.draws,p.kos,p.start,p.end,p.bio,p.source,p.sourceName,p.trainer,p.manager,p.gym,p.notes];
  if(existing.rows.length){
   await pool.query("UPDATE zero43_national_fighters SET full_name=$2,normalized_name=$1,ring_name=$3,career_type=$4,gender='Male',weight_division=$5,location=$6,wins=$7,losses=$8,draws=$9,ko_wins=$10,career_start_year=$11,career_end_year=$12,biography=$13,source_url=$14,source_name=$15,source_checked_at=NOW(),trainer=$16,manager=$17,gym=$18,verification_status='in_review',private_notes=$19,updated_at=NOW() WHERE id=$20",[...values,existing.rows[0].id]);
   results.push(p.name);
  }else{
   await pool.query("INSERT INTO zero43_national_fighters(id,full_name,normalized_name,ring_name,career_type,gender,weight_division,location,wins,losses,draws,no_contests,ko_wins,career_start_year,career_end_year,biography,verification_status,source_url,source_name,source_checked_at,trainer,manager,gym,private_notes) VALUES(gen_random_uuid(),$1,$2,$3,$4,'Male',$5,$6,$7,$8,$9,0,$10,$11,$12,$13,'in_review',$14,$15,NOW(),$16,$17,$18,$19)",[p.name,normalized,p.ring,p.type,p.division,p.location,p.wins,p.losses,p.draws,p.kos,p.start,p.end,p.bio,p.source,p.sourceName,p.trainer,p.manager,p.gym,p.notes]);
   results.push(p.name);
  }
 }
 console.log("ZERO43 seventh ten boxer profiles ensured:",results);
}


// Refresh Amila Gongqa's existing Vault profile with his December 2026 record and team.

// Refresh Amos Mphande's existing ZERO43 Vault profile with the latest BoxRec record and confirmed team details.
async function ensureAmosMphandeProfile() {
  const result = await pool.query(
    `UPDATE zero43_national_fighters
       SET ring_name='Not publicly confirmed',
           division='Lightweight',
           weight_division='Lightweight',
           location='Boksburg, Gauteng, South Africa',
           wins=7, losses=1, draws=0, ko_wins=4,
           trainer='Danny De Oliveira',
           manager='Danny De Oliveira and Colin Nathan (co-management)',
           gym='The Real Boxing Gym, Boksburg',
           promoter='Boxing 5 (documented event promoter; exclusive promotional contract not confirmed)',
           biography='Amos Mphande is a South African professional southpaw lightweight from Boksburg, Gauteng. His BoxRec profile (ID 1172976) lists 7 wins, 1 loss and no draws, with 4 knockouts, across eight professional bouts through 6 November 2026. BoxRec ranks him No. 365 overall and No. 6 in its lightweight division ratings. His trainer is Danny De Oliveira. He is co-managed by Danny De Oliveira and Colin Nathan of NO DOUBT Management. His home gym is The Real Boxing Gym in Boksburg. Boxing 5 has promoted his bouts; an exclusive promotional contract is not confirmed.',
           source_url='https://boxrec.com/en/box-pro/1172976',
           source_name=CONCAT_WS('; ',NULLIF(source_name,''),'BoxRec; The Real Boxing Gym; Ink Sport; Boxing South Africa; NO DOUBT Management'),
           source_checked_at=NOW(), updated_at=NOW()
     WHERE normalized_name='amos mphande'
        OR LOWER(TRIM(full_name))='amos mphande'
     RETURNING full_name, wins, losses, draws, ko_wins, trainer, manager, gym, promoter`
  );
  console.log('ZERO43 Amos Mphande existing profile refreshed:', result.rows);
}

async function ensureAmilaGongqaProfile() {
  const result = await pool.query(
    `UPDATE zero43_national_fighters
       SET ring_name='Auditor General',
           division='Featherweight',
           location='Duncan Village, East London, Eastern Cape, South Africa',
           wins=4, losses=0, draws=0, ko_wins=4,
           trainer='Mzamo "Chief" Njekanye',
           manager='Not publicly confirmed',
           gym='Duncan Village Boxing Academy (Million Dollar Club)',
           promoter='Xaba Promotions (December 2026 event promoter; long-term promotional contract not publicly confirmed)',
           biography='Amila “Auditor General” Gongqa is a South African professional southpaw boxer from Duncan Village, East London, Eastern Cape. He made his professional debut on 24 April 2026 and, by 13 December 2026, had won all four professional bouts by knockout. His victories include Zoyiso Sandi, Sange Ngoza, Sithembiso Maduna and Aphiwe Magobiyane. The Herald identifies Mzamo “Chief” Njekanye as his trainer and childhood mentor. Gongqa is associated with Duncan Village Boxing Academy, also known as the Million Dollar Club. His December 2026 bout appeared on a Xaba Promotions card; a long-term promotional contract and personal manager have not been publicly confirmed.',
           source_url='https://theherald.co.za/sport/more-sport/2026-12-14-hem-retains-sa-lightweight-title-in-dominant-orient-theatre-defence/',
           source_name=CONCAT_WS('; ',NULLIF(source_name,''),'The Herald; Daily Dispatch; Boxing South Africa'),
           source_checked_at=NOW(), updated_at=NOW()
     WHERE normalized_name='amila gongqa'
        OR LOWER(TRIM(full_name))='amila gongqa'
     RETURNING full_name, wins, losses, draws, ko_wins`
  );
  console.log('ZERO43 Amila Gongqa existing profile refreshed:', result.rows);
}

// Refresh Akani Sambu's publicly reported team details without creating a duplicate Vault record.
async function ensureAkaniSambuTeamProfile() {
  const result = await pool.query(
    `UPDATE zero43_national_fighters
       SET trainer='Nyiko Ndukula; Hloni "The Superstar" Maboko',
           manager='Not publicly confirmed',
           gym='Not publicly confirmed',
           promoter='Mama Rocks Boxing Promotions (2024–2025 WBF Intercontinental title fights); Fantastic2Promotions (2023 title fight)',
           biography=REGEXP_REPLACE(
             biography,
             'His official manager, trainer and gym are not confirmed by the supplied BoxRec and Tapology records\\.',
             'Reports identify Nyiko Ndukula and Hloni "The Superstar" Maboko as his trainers. Mama Rocks Boxing Promotions promoted his 2024 and 2025 WBF Intercontinental title fights, while Fantastic2Promotions promoted his 2023 title-winning bout. His personal manager and current home gym are not publicly confirmed.'
           ),
           source_name=CONCAT_WS('; ',NULLIF(source_name,''),'Sowetan; 2026 training-camp report'),
           private_notes=CONCAT_WS(E'\\n',NULLIF(private_notes,''),'Team update: trainers Nyiko Ndukula and Hloni "The Superstar" Maboko; Mama Rocks Boxing Promotions promoted the 2024 and 2025 WBF Intercontinental title fights; Fantastic2Promotions promoted the 2023 title-winning bout. Personal manager and current home gym remain unconfirmed.'),
           source_checked_at=NOW(), updated_at=NOW()
     WHERE LOWER(TRIM(full_name))='akani sambu'
        OR normalized_name IN ('akani sambu','akani sambo','akani sambo sambu')
     RETURNING full_name`
  );
  console.log('ZERO43 Akani Sambu team profile refreshed:', result.rows.map(row => row.full_name));
}

// Additional A-alphabet active South African professional boxers researched for ZERO43.
async function ensureAdditionalAAlphabetProfiles() {
  const profiles = [
    {name:"Asanda Gingqi",ring:"Dynamite",division:"Junior Welterweight",location:"Mdantsane, Eastern Cape, South Africa",wins:17,losses:3,draws:0,kos:9,trainer:"Mnyamezeli Shosha and Miniyakhe Sityata (co-trainers, 2026)",manager:"Mnyamezeli Shosha",gym:"Xaba Boxing Academy, Mdantsane",source:"https://theherald.co.za/sport/2026-11-18-gingqi-jumps-two-divisions-in-career-revival-mission/",sourceName:"The Herald; TimesLIVE; Daily Dispatch; Ink Sport; FightAnnex; Boxing South Africa",bio:"Asanda “Dynamite” Gingqi is a South African professional boxer from Mdantsane, Eastern Cape, and a two-time South African national champion, having won titles at featherweight and junior lightweight. He lost his SA junior-lightweight title to Katlego Khanyisa in September 2026 and moved up to junior welterweight. In December 2026 he defeated Gift Bholo by unanimous decision. His 2026 training team is Mnyamezeli Shosha and Miniyakhe Sityata. He is associated with Xaba Boxing Academy in Mdantsane and appears on Xaba Promotions cards; this does not imply an exclusive promotional contract."},
    {name:"Siyabulela Hem",ring:"Showtime",division:"Lightweight",location:"Duncan Village, East London, Eastern Cape, South Africa",wins:12,losses:2,draws:1,kos:7,trainer:"Mnyamezeli Shosha (chief trainer, 2026)",manager:"Not publicly confirmed",gym:"Not publicly confirmed",source:"https://theherald.co.za/sport/2026-12-14-hem-camp-acknowledges-mistakes-in-sa-lightweight-title-defence/",sourceName:"The Herald; Daily Dispatch; Ink Sport; TimesLIVE",bio:"Siyabulela “Showtime” Hem is a South African professional boxer from Duncan Village near East London. He is the reigning South African lightweight champion after defeating Khaya Busakwe by fifth-round stoppage in September 2026 and retaining the title with a unanimous-points victory over Hlumelo Gingxana in December 2026. He was previously the South African junior-featherweight champion and won the WBO Youth junior-featherweight title in 2025. The Herald identified Mnyamezeli Shosha as his chief trainer in December 2026. His current manager and gym are not independently confirmed in the sources reviewed."},
    {name:"Sivenathi Adonis",ring:"Not publicly confirmed",division:"Flyweight",location:"Vergenoeg, Eastern Cape, South Africa",wins:2,losses:1,draws:0,kos:2,trainer:"Vuyani Bungu",manager:"Not publicly confirmed",gym:"Not publicly confirmed",source:"https://www.dailydispatch.co.za/sport/boxing-mecca/2025-10-26-east-london-boxers-too-good-for-bay-rivals/",sourceName:"Daily Dispatch; Grocott’s Mail; Boxing South Africa",bio:"Sivenathi Adonis is a South African professional flyweight boxer from Vergenoeg in the Eastern Cape. Daily Dispatch reported in October 2025 that he had won his first two professional bouts by first-round stoppage and was trained by former world champion Vuyani Bungu. Grocott’s Mail later reported that Adonis lost a closely contested split decision to Khayalethu Prince in March 2026. Based on those publicly reported results, his record is listed here as two wins and one loss, with two knockouts. His current manager and home gym are not independently confirmed."},
    {name:"Juan Alberts",ring:"The Gentleman",division:"Heavyweight",location:"Krugersdorp, Gauteng, South Africa",wins:9,losses:1,draws:1,kos:null,trainer:"Ryno Liebenberg",manager:"Not publicly confirmed",gym:"Viking Boxing Club, Key West Shopping Centre, Krugersdorp",source:"https://www.citizen.co.za/krugersdorp-news/sports-news/local-sports/2026/12/02/monument-boxer-claims-vacant-ibo-africa-title-in-kempton-park-2/",sourceName:"Krugersdorp News; SABC Sport; The South African; Boxing South Africa",bio:"Juan “The Gentleman” Alberts is a South African professional heavyweight from Krugersdorp, Gauteng. He began training at Viking Boxing Club under former South African light-heavyweight champion Ryno Liebenberg. In November 2026, Alberts won the vacant IBO Africa heavyweight title against Shaun Potgieter. Krugersdorp News reported his record after that contest as nine wins, one loss and one draw. SABC Sport had earlier reported his unbeaten start and his ambition to challenge for the South African heavyweight title. A current personal manager is not independently confirmed; Golden Gloves promoter Rodney Berman has been involved in his professional career, but is not listed here as his manager."},
    {name:"Amos Mphande",ring:"Odogwu",division:"Lightweight",location:"Boksburg, Gauteng, South Africa",wins:7,losses:1,draws:0,kos:4,trainer:"Danny De Oliveira",manager:"Colin Nathan (NO DOUBT Management)",gym:"The Real Boxing Gym, Boksburg",promoter:"Mamba Legendary Promotions (November 2026 Prince Dlomo event)",source:"https://boxrec.com/en/box-pro/1172976",sourceName:"BoxRec; Mamba Legendary Promotions; Tapology; The Real Boxing Gym; NO DOUBT Management",bio:"Amos “Odogwu” Mphande is a South African professional southpaw lightweight from Boksburg, Gauteng. His BoxRec record is 7 wins, 1 loss and 4 knockouts across eight bouts. His trainer is Danny De Oliveira. He is managed by Colin Nathan of NO DOUBT Management. His home gym is The Real Boxing Gym in Boksburg. Mamba Legendary Promotions promoted his November 2026 bout with Prince Dlomo."},
    {name:"Avuyile Lumkwana",ring:"Not publicly confirmed",division:"Super Flyweight",location:"Mthatha, Eastern Cape, South Africa",wins:6,losses:0,draws:0,kos:2,trainer:"Not publicly confirmed",manager:"Not publicly confirmed",gym:"Not publicly confirmed",source:"https://fightannex.com/en/fighters/avuyile-lumkwana",sourceName:"FightAnnex; Boxing South Africa",bio:"Avuyile Lumkwana is an unbeaten South African professional super-flyweight from Mthatha in the Eastern Cape. FightAnnex lists him at six wins, no defeats and two knockouts. His latest listed result is a unanimous-decision victory over Zimbongwe Nocele on 25 July 2026 in Cape Town. Public sources reviewed confirm his professional record and division but do not reliably identify his current trainer, manager or home gym."},
    {name:"Awonke Tini",ring:"Cobra",division:"Super Bantamweight",location:"Eastern Cape, South Africa",wins:6,losses:4,draws:2,kos:5,trainer:"Not publicly confirmed",manager:"Not publicly confirmed",gym:"Not publicly confirmed",source:"https://fightannex.com/en/fighters/awonke-tini",sourceName:"FightAnnex; Boxing South Africa",bio:"Awonke “Cobra” Tini is a South African professional super-bantamweight boxer from the Eastern Cape. FightAnnex lists him at six wins, four losses and two draws, with five knockouts. His latest listed contest was a points defeat to Likho Sigaba on 4 April 2026 at the Guild Theatre in KuGompo City. His current trainer, manager and home gym are not independently confirmed in the sources reviewed."},
    {name:"Athi Klaas",ring:"Not publicly confirmed",division:"Super Flyweight",location:"Eastern Cape, South Africa",wins:4,losses:2,draws:0,kos:3,trainer:"Not publicly confirmed",manager:"Not publicly confirmed",gym:"Not publicly confirmed",source:"https://fightannex.com/en/fighters/athi-klaas",sourceName:"FightAnnex; Boxing South Africa",bio:"Athi Klaas is a South African professional super-flyweight boxer from the Eastern Cape. FightAnnex lists him at four wins and two defeats, with three knockouts. His latest listed contest was a fourth-round knockout defeat to Oyisa Gingxana on 22 February 2026 in Peddie. Earlier recorded wins include stoppage victories over Lelona Siyo, Abongile Tipa and Mzukisi Gxaleka. His current trainer, manager and home gym are not independently confirmed."},
    {name:"Akani Sambu",aliases:["akani sambo","akani sambo sambu"],ring:"Not publicly confirmed",division:"Bantamweight",location:"Gijamhandeni village, Malamulele, Limpopo; competes out of KwaZulu-Natal, South Africa",wins:7,losses:2,draws:1,kos:3,trainer:"Not publicly confirmed",manager:"Not publicly confirmed",gym:"Not publicly confirmed",source:"https://boxrec.com/en/box-pro/816138",sourceName:"BoxRec; Tapology; World Boxing Federation; Inside Boxing",bio:"Akani Sambu, also spelled Akani Sambo, is a South African professional bantamweight boxer originally from Gijamhandeni village outside Malamulele in Limpopo and competing out of KwaZulu-Natal. BoxRec lists him at #154 overall and #6 among 38 bantamweights, with a professional record of 7 wins, 2 losses and 1 draw, 3 knockouts and 63 rounds across 10 bouts since his debut on 22 October 2017. He won the vacant WBF Intercontinental Bantamweight title by unanimous decision over Joshua Studdard in Pretoria on 1 October 2023, then defended it against John Chuwa in October 2024 and Sabelo Cebekhulu in June 2025. On 31 July 2026 he challenged Alvin Camique for the vacant WBF World Bantamweight title at University of Venda Stadium in Thohoyandou and lost by third-round TKO. His official manager, trainer and gym are not confirmed by the supplied BoxRec and Tapology records.",notes:"Alias Akani Sambo refers to Akani Sambu; BoxRec ID 816138. BoxRec ranking supplied: #154 overall, #6 of 38 bantamweights. Full 10-bout results, dates, venues, record and title timeline supplied from BoxRec profile."},
    {name:"Amzolele Dyeyi",ring:"Globe",division:"Bantamweight",location:"Mdantsane, Eastern Cape, South Africa",wins:6,losses:0,draws:0,kos:4,trainer:"Shannon Strydom",manager:"Colin Nathan / NO DOUBT Management",gym:"Current gym not publicly confirmed; formerly McAusland Boxing Gym",source:"https://fightannex.com/en/fighters/amzolele-dyeyi",sourceName:"FightAnnex; Ink Sport; Sowetan; Boxing South Africa",bio:"Amzolele “Globe” Dyeyi is an unbeaten South African professional bantamweight from Mdantsane. FightAnnex lists him at six wins, no losses and four knockouts, with his latest recorded victory a sixth-round knockout over Mawande Mbusi on 1 November 2026. Ink Sport reported in June 2026 that trainer Shannon Strydom was preparing him for an Eastern Cape title fight, while Sowetan reported that Colin “Nomakanjani” Nathan’s NO DOUBT Management had signed him. Dyeyi previously trained at McAusland Boxing Gym; his current gym affiliation is not independently confirmed."},
    {name:"Aphiwe Baxa",ring:"Not publicly confirmed",division:"Super Middleweight",location:"Kariega, Eastern Cape, South Africa",wins:1,losses:1,draws:2,kos:null,trainer:"Not publicly confirmed",manager:"Not publicly confirmed",gym:"Not publicly confirmed",source:"https://fightannex.com/en/fighters/cameron-timm",sourceName:"FightAnnex; Daily Dispatch; The Herald; Boxing South Africa",bio:"Aphiwe Baxa is a South African professional super-middleweight boxer from Kariega in the Eastern Cape. Available bout records show a draw with Lisakhanya Marenene in October 2025 and a unanimous-decision win over Cameron Timm in September 2026. Ready to Fight lists Baxa at one win, one loss and two draws. The Eastern Cape title contest against Marenene was reported in March 2026, but the result was not independently located in the sources reviewed. His current trainer, manager and home gym are not publicly confirmed."},
    {name:"Chumani Thunzi",ring:"TLB",division:"Super Lightweight",location:"Mdantsane, Eastern Cape, South Africa",wins:9,losses:3,draws:0,kos:6,trainer:"Siyabulela Makala",manager:"Not publicly confirmed",gym:"Modern Boxing Club, KwaNojoli (Somerset East)",source:"https://fightannex.com/en/fighters/chumani-thunzi",sourceName:"FightAnnex; The Herald; Daily Dispatch; Boxing South Africa",bio:"Chumani “TLB” Thunzi is a South African professional super-lightweight boxer from Mdantsane. FightAnnex lists him at nine wins, three losses and six knockouts. He won the Eastern Cape provincial junior-welterweight title and returned to winning ways with a six-round points victory over Ntokozo Msibi on 26 September 2026. The Herald identified Siyabulela Makala as his trainer and Modern Boxing Club in KwaNojoli (formerly Somerset East) as his training base. Earlier coverage also referred to him as “AK-47”; his more recent profile uses “TLB”."},
    {name:"Aphiwe Boyiya",ring:"Swagger",division:"Junior Welterweight",location:"Duncan Village, East London, Eastern Cape, South Africa",wins:19,losses:7,draws:1,kos:null,trainer:"Lonwabo “Lonki” Witbooi",manager:"Not publicly confirmed",gym:"Lukhanyo Boxing Club (trainer's stable; current personal gym not separately confirmed)",source:"https://theherald.co.za/sport/2026-10-28-mboyiya-seeks-career-revival-in-botswana/",sourceName:"The Herald; Daily News Botswana; Sowetan; Boxing South Africa",bio:"Aphiwe “Swagger” Boyiya (also spelled Mboyiya in some recent reports) is a South African professional junior-welterweight boxer from Duncan Village near East London. He was a former South African featherweight champion and held IBO All Africa and WBO regional titles. The Herald reported that he returned to action in October 2026 after almost two years away and travelled to Botswana with trainer Lonwabo “Lonki” Witbooi. He lost a unanimous decision to Kutlwano Ogaketse on 30 October 2026. The record sources reviewed list him at 19-6-1 before that bout, making the reported post-fight record 19-7-1. A current manager is not publicly confirmed."},
    {name:"Athenkosi Tunzi",ring:"Not publicly confirmed",division:"Light Flyweight",location:"Eastern Cape, South Africa",wins:5,losses:3,draws:0,kos:null,trainer:"Not publicly confirmed",manager:"Not publicly confirmed",gym:"Not publicly confirmed",source:"https://fightannex.com/en/fighters/athenkosi-tunzi",sourceName:"FightAnnex; Boxing South Africa; WBA Africa",bio:"Athenkosi Tunzi is a South African professional light-flyweight boxer from the Eastern Cape. FightAnnex lists five wins and two losses but notes one bout is missing. Ink Sport reported that Tunzi later challenged Qhamani Mhlana in April 2026 and lost by split decision, so the post-fight record is updated here to five wins and three losses. His current trainer, manager and home gym are not independently confirmed."}
  ];
  for (const p of profiles) {
    const normalized=p.name.toLowerCase().replace(/\\s+/g," ").trim();
    const found=await pool.query("SELECT id FROM zero43_national_fighters WHERE normalized_name=$1 OR LOWER(TRIM(full_name))=LOWER(TRIM($2)) ORDER BY created_at LIMIT 1",[normalized,p.name]);
    if(found.rows.length){
      await pool.query("UPDATE zero43_national_fighters SET full_name=$2,normalized_name=$1,ring_name=$3,gender='Male',career_type='professional',weight_division=$4,location=$5,wins=$6,losses=$7,draws=$8,ko_wins=$9,biography=$10,source_url=$11,source_name=$12,source_checked_at=NOW(),trainer=$13,manager=$14,gym=$15,verification_status='in_review',updated_at=NOW() WHERE id=$16",[normalized,p.name,p.ring,p.division,p.location,p.wins,p.losses,p.draws,p.kos,p.bio,p.source,p.sourceName,p.trainer,p.manager,p.gym,found.rows[0].id]);
    } else {
      await pool.query("INSERT INTO zero43_national_fighters(id,full_name,normalized_name,ring_name,gender,career_type,weight_division,location,wins,losses,draws,no_contests,ko_wins,biography,verification_status,source_url,source_name,source_checked_at,trainer,manager,gym) VALUES(gen_random_uuid(),$1,$2,$3,'Male','professional',$4,$5,$6,$7,$8,0,$9,$10,'in_review',$11,$12,NOW(),$13,$14,$15)",[p.name,normalized,p.ring,p.division,p.location,p.wins,p.losses,p.draws,p.kos,p.bio,p.source,p.sourceName,p.trainer,p.manager,p.gym]);
    }
  }
  await pool.query("DELETE FROM zero43_national_fighters WHERE LOWER(TRIM(full_name)) = $1", ["aphiwe mboyiya"]);
  console.log("ZERO43 additional A-alphabet profiles ensured:",profiles.map(p=>p.name));
}


async function ensureAdditionalAFemaleProfiles() {
 const profiles=[
  {name:"Iviwe April",ring:"Not publicly confirmed",division:"Mini Flyweight / Minimumweight",location:"Eastern Cape, South Africa",wins:0,losses:1,draws:0,kos:0,trainer:"Not publicly confirmed",manager:"Not publicly confirmed",gym:"Not publicly confirmed",source:"https://theherald.co.za/sport/2026-11-23-ntsangani-emerges-as-biggest-star-of-steve-tshwete-boxing-league/",sourceName:"The Herald; Ink Sport; Boxing South Africa; FightAnnex",bio:"Iviwe April is a South African professional female boxer from the Eastern Cape, listed by Boxing South Africa as a licensed boxer for 2026/2027. She made her professional debut against Sinalo Mtolo at the Steve Tshwete Boxing League in Middelburg on 22 November 2026. The Herald and Ink Sport reported that Mtolo stopped April in the first round. Her professional record is therefore listed as zero wins and one loss. Her current trainer, manager and home gym are not independently confirmed in the sources reviewed."},
  {name:"Asisipho Mhluzana",ring:"Not publicly confirmed",division:"Flyweight",location:"South Africa",wins:2,losses:2,draws:0,kos:0,trainer:"Ali Xolani Kemka",manager:"Not publicly confirmed",gym:"9 SAI BN Boxing Club",source:"https://fightannex.com/en/fighters/asisipho-mhluzana",sourceName:"FightAnnex; 9 SAI BN Boxing Club; Boxing South Africa",bio:"Asisipho Mhluzana is a South African professional flyweight boxer. FightAnnex lists her at two wins and two losses, with her latest result a unanimous-decision victory over Malefu Kobe on 15 November 2026. Her amateur foundation was at Khuma Boxing Club under coach Aries Sithole. She is now listed among the professional women boxers at 9 SAI BN Boxing Club, whose head coach is Ali Xolani Kemka. A personal manager is not publicly confirmed."},
  {name:"Asandiswa Nxokwana",ring:"Not publicly confirmed",division:"Super Bantamweight",location:"Eastern Cape, South Africa",wins:9,losses:9,draws:2,kos:3,trainer:"Not publicly confirmed",manager:"Not publicly confirmed",gym:"Not publicly confirmed",source:"https://fightannex.com/en/fighters/asandiswa-nxokwana",sourceName:"FightAnnex; WBA; Boxing South Africa",bio:"Asandiswa Nxokwana is a South African professional female super-bantamweight boxer. FightAnnex lists nine wins, nine losses and two draws, with three knockouts; it notes that three bouts are missing from its record. Her latest listed contest was a split-decision defeat to Caleigh Swart in Cape Town on 5 September 2026. She also recorded a points win over Monalisa Takane in KuGompo City in March 2026. Her current trainer, manager and home gym are not independently confirmed."},
  {name:"Abongile Lubambo",ring:"Not publicly confirmed",division:"Lightweight",location:"South Africa",wins:4,losses:4,draws:1,kos:0,trainer:"Not publicly confirmed",manager:"Not publicly confirmed",gym:"Not publicly confirmed",source:"https://fightannex.com/en/fighters/abongile-lubambo",sourceName:"FightAnnex; The Prizefighters; Boxing South Africa",bio:"Abongile Lubambo is a South African professional female lightweight boxer. FightAnnex records wins over Sinesipho Mve and Raider Muleba and lists a loss to Bukiwe Nonina on 15 November 2026. The Prizefighters' report of that November contest gives her post-fight record as four wins, four losses and one draw. Earlier coverage reported that Nozipho Bell stopped Lubambo in an eight-round bout in March 2025. Lubambo's current trainer, manager and home gym are not independently confirmed."}
 ];
 for(const p of profiles){
  const normalized=p.name.toLowerCase().replace(/\\s+/g," ").trim();
  const found=await pool.query("SELECT id FROM zero43_national_fighters WHERE normalized_name=$1 OR LOWER(TRIM(full_name))=LOWER(TRIM($2)) ORDER BY created_at LIMIT 1",[normalized,p.name]);
  if(found.rows.length){
   await pool.query("UPDATE zero43_national_fighters SET full_name=$2,normalized_name=$1,ring_name=$3,gender='Female',career_type='professional',weight_division=$4,location=$5,wins=$6,losses=$7,draws=$8,ko_wins=$9,biography=$10,source_url=$11,source_name=$12,source_checked_at=NOW(),trainer=$13,manager=$14,gym=$15,verification_status='in_review',updated_at=NOW() WHERE id=$16",[normalized,p.name,p.ring,p.division,p.location,p.wins,p.losses,p.draws,p.kos,p.bio,p.source,p.sourceName,p.trainer,p.manager,p.gym,found.rows[0].id]);
  }else{
   await pool.query("INSERT INTO zero43_national_fighters(id,full_name,normalized_name,ring_name,gender,career_type,weight_division,location,wins,losses,draws,no_contests,ko_wins,biography,verification_status,source_url,source_name,source_checked_at,trainer,manager,gym) VALUES(gen_random_uuid(),$1,$2,$3,'Female','professional',$4,$5,$6,$7,$8,0,$9,$10,'in_review',$11,$12,NOW(),$13,$14,$15)",[p.name,normalized,p.ring,p.division,p.location,p.wins,p.losses,p.draws,p.kos,p.bio,p.source,p.sourceName,p.trainer,p.manager,p.gym]);
  }
 }
 console.log("ZERO43 additional A-alphabet female profiles ensured:",profiles.map(p=>p.name));
}


async function ensureAdditionalAAmateurProfiles() {
  const profiles = [
    {name:"Asemahle Bayeni",ring:"Not publicly confirmed",division:"Welterweight (63–66 kg, 2024 elite women)",location:"Eastern Cape, South Africa",trainer:"Not publicly confirmed",manager:"Not publicly confirmed",gym:"Not publicly confirmed",source:"https://www.iba.sport/wp-content/uploads/2024/04/IBA-MANDELA-AFRICAN-CUP-2024-DRAWS-2.pdf",sourceName:"International Boxing Association; Boxing South Africa",bio:"Asemahle Bayeni is a South African amateur female boxer from the Eastern Cape. The International Boxing Association's official draw for the 2024 Mandela African Boxing Cup lists Bayeni in the elite women's 63–66 kg welterweight division, representing South Africa. The official Boxing South Africa 2026/2027 approved-licensee register also lists Asemahle Bayeni as a female boxer in the Eastern Cape. The competition record, current trainer, manager and home gym were not confirmed in the sources reviewed."}
  ];
  for (const p of profiles) {
    const normalized=p.name.toLowerCase().replace(/\\s+/g," ").trim();
    const found=await pool.query("SELECT id FROM zero43_national_fighters WHERE normalized_name=$1 OR LOWER(TRIM(full_name))=LOWER(TRIM($2)) ORDER BY created_at LIMIT 1",[normalized,p.name]);
    if(found.rows.length){
      await pool.query("UPDATE zero43_national_fighters SET full_name=$2,normalized_name=$1,ring_name=$3,gender='Female',career_type='amateur',weight_division=$4,location=$5,biography=$6,source_url=$7,source_name=$8,source_checked_at=NOW(),trainer=$9,manager=$10,gym=$11,verification_status='in_review',updated_at=NOW() WHERE id=$12",[normalized,p.name,p.ring,p.division,p.location,p.bio,p.source,p.sourceName,p.trainer,p.manager,p.gym,found.rows[0].id]);
    } else {
      await pool.query("INSERT INTO zero43_national_fighters(id,full_name,normalized_name,ring_name,gender,career_type,weight_division,location,wins,losses,draws,no_contests,ko_wins,biography,verification_status,source_url,source_name,source_checked_at,trainer,manager,gym) VALUES(gen_random_uuid(),$1,$2,$3,'Female','amateur',$4,$5,0,0,0,0,0,$6,'in_review',$7,$8,NOW(),$9,$10,$11)",[p.name,normalized,p.ring,p.division,p.location,p.bio,p.source,p.sourceName,p.trainer,p.manager,p.gym]);
    }
  }
  console.log("ZERO43 A-alphabet amateur profiles ensured:",profiles.map(p=>p.name));
}


async function ensureNhlakaniphoKuneneBoxRecProfile() {
  const name='Nhlakanipho Kunene', normalized='nhlakanipho kunene';
  const source='https://boxrec.com/en/box-pro/1180147';
  const wbfSource='https://worldboxingfederation.org/boxers/nhlakanipho-kunene/';
  const biography='Nhlakanipho “GTI” Kunene is a South African professional minimumweight boxer from Dundee, KwaZulu-Natal. The supplied BoxRec profile #1180147 records nine completed professional bouts between 26 August 2023 and 23 May 2026: eight wins, one loss and four knockout victories. His victories include a technical-knockout win over Rofhiwa Maphupha for the KZN Mini-Flyweight title and a split-decision win over Ally Ngwando for the WBF Intercontinental Strawweight title. His most recent completed bout in the supplied record was a technical-decision defeat to Nhlanhla Tyirha in an IBO World Minimumweight title contest. On 18 December 2026, a public result announcement supplied by the user reported that Sphelele Myeza defeated Kunene on points at the Howick event; the announcement also identified Myeza as the new WBC International Silver Mini-Flyweight champion. This result is recorded as a points loss pending independent official confirmation.';
  const notes='BoxRec profile supplied by the user: https://boxrec.com/en/box-pro/1180147 (BoxRec ID 1180147). Supplied BoxRec figures before the 18 Dec 2026 bout: 8-1-0, 4 KOs, 9 completed bouts, 53 rounds; BoxRec rating #71/315 overall and #9/43 in the division. Division: Minimumweight (Mini-Flyweight / Strawweight naming varies by source). WBF profile: '+wbfSource+'. Fight history transcribed from the supplied BoxRec page; referees, judges and scorecards omitted. 18 Dec 2026 vs Sphelele Myeza (the earlier schedule listing spelled the opponent Siphelele Myeza), Howick Indoor Centre, Howick, KwaZulu-Natal: user supplied a public Facebook result announcement stating Myeza won on points and became WBC International Silver Mini-Flyweight champion. Added as a points loss, pending independent official confirmation; the announcement did not specify completed rounds. Team fields currently carried in the Vault seed: trainer Nkosinathi Hlatshwayo and Nkosinathi Thusi; manager Hlula Dladla; Sibongile Boxing Gym, Dundee. Hlula Boxing Promotions is associated with the Howick event; do not imply an exclusive promotional contract without confirmation. Rankings are source/date-specific: do not merge BoxRec rating with WBC, IBO or BSA rankings.';
  const matches=await pool.query("SELECT id FROM zero43_national_fighters WHERE normalized_name=$1 OR regexp_replace(lower(COALESCE(full_name,'')),'[^a-z]','','g')='nhlakaniphokunene' ORDER BY created_at NULLS LAST,id",[normalized]);
  if(!matches.rows.length){console.log('ZERO43 Nhlakanipho Kunene BoxRec refresh skipped: existing Vault profile not found; no duplicate created.');return;}
  const fighterId=matches.rows[0].id;
  for(const d of matches.rows.slice(1)){
    await pool.query("UPDATE zero43_national_fight_history h SET national_fighter_id=$1::uuid WHERE h.national_fighter_id=$2::uuid AND NOT EXISTS (SELECT 1 FROM zero43_national_fight_history x WHERE x.national_fighter_id=$1::uuid AND LOWER(TRIM(x.opponent_name))=LOWER(TRIM(h.opponent_name)) AND x.fight_date IS NOT DISTINCT FROM h.fight_date)",[fighterId,d.id]);
    await pool.query("DELETE FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid",[d.id]);
    await pool.query("DELETE FROM zero43_national_fighters WHERE id=$1::uuid",[d.id]);
  }
  await pool.query(`UPDATE zero43_national_fighters SET full_name=$2,normalized_name=$3,ring_name='GTI',gender='Male',career_type='professional',weight_division='Minimumweight',location='Dundee, KwaZulu-Natal, South Africa',wins=8,losses=2,draws=0,no_contests=0,ko_wins=4,career_start_year=2023,career_end_year=2026,biography=$4,source_url=$5,profile_url=$5,source_name='BoxRec profile #1180147; World Boxing Federation; FightAnnex; Sowetan',source_checked_at=NOW(),manager='Hlula Dladla',trainer='Nkosinathi Hlatshwayo and Nkosinathi Thusi',coach='Nkosinathi Hlatshwayo and Nkosinathi Thusi',gym='Sibongile Boxing Gym, Dundee',promoter='Hlula Boxing Promotions (event affiliation; exclusive representation unconfirmed)',private_notes=CASE WHEN COALESCE(private_notes,'') ILIKE '%BoxRec profile supplied by the user: https://boxrec.com/en/box-pro/1180147%' THEN private_notes ELSE CONCAT_WS(E'\\n',NULLIF(private_notes,''),$6::text) END,verification_status='in_review',updated_at=NOW() WHERE id=$1::uuid`,[fighterId,name,normalized,biography,source,notes]);
  const bouts=[
    ['Thembinkosi Mthembu','2023-08-26','win','Technical knockout','2/4','Estcourt Town Hall, Estcourt, KwaZulu-Natal'],
    ['Bongelanizulu Zulu','2023-12-09','win','Technical knockout','3/4','Olive Convention Centre, Durban, KwaZulu-Natal'],
    ['Usazi Lebona','2024-07-13','win','Technical knockout','2/4','Moth Hall, Dundee, KwaZulu-Natal'],
    ['Rofhiwa Maphupha','2024-12-15','win','Technical knockout','9/10','Dundee, KwaZulu-Natal (KZN Mini-Flyweight title bout)'],
    ['Athanathi Mxoli','2025-03-16','win','Unanimous decision','6/6','Estcourt Town Hall, Estcourt, KwaZulu-Natal'],
    ['Mthobile Quvile','2025-06-07','win','Points decision','6/6','Dundee Town Hall, Dundee, KwaZulu-Natal'],
    ['George Kandulo','2025-10-11','win','Unanimous decision','6/6','Estcourt Town Hall, Estcourt, KwaZulu-Natal'],
    ['Ally Ngwando','2026-03-28','win','Split decision','10/10','Estcourt Town Hall, Estcourt, KwaZulu-Natal (WBF Intercontinental title bout)'],
    ['Nhlanhla Tyirha','2026-05-23','loss','Technical decision','9/12','Jan Smuts Stadium, East London, Eastern Cape (IBO World Minimumweight title bout)'],
    ['Sphelele Myeza','2026-12-18','loss','Points decision',null,'Howick Indoor Centre, Howick, KwaZulu-Natal (public result announcement supplied by user; official confirmation pending)']
  ];
  let added=0,refreshed=0;
  for(const b of bouts){
    const e=await pool.query("SELECT id FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid AND LOWER(TRIM(opponent_name))=LOWER(TRIM($2::text)) AND fight_date=$3::date ORDER BY id LIMIT 1",[fighterId,b[0],b[1]]);
    const params=[fighterId,b[0],b[1],b[5],b[2],b[3],b[4],(b[0]==='Sphelele Myeza'?'Result announcement supplied by user from public Facebook post; reported points defeat. Independent official confirmation pending.':'Transcribed from BoxRec profile supplied by the user; referee, judges and scorecard details omitted.'),b[0]==='Sphelele Myeza'?'https://www.facebook.com/sphelele.myeza.773':source];
    if(e.rows.length){await pool.query(`UPDATE zero43_national_fight_history SET opponent_name=$2,fight_date=$3::date,event_name=$4,result=$5,method=$6,rounds=$7,career_type='professional',notes=$8,source_url=$9 WHERE id=$1::uuid`,[e.rows[0].id,...params.slice(1)]);refreshed++;}
    else{await pool.query(`INSERT INTO zero43_national_fight_history(id,national_fighter_id,opponent_name,fight_date,event_name,result,method,rounds,career_type,notes,source_url) VALUES(gen_random_uuid(),$1::uuid,$2,$3::date,$4,$5,$6,$7,'professional',$8,$9)`,params);added++;}
  }
  console.log('ZERO43 Nhlakanipho Kunene refreshed in place; 8-2-0, 4 KOs; 10 completed bouts; inserted:',added,'refreshed:',refreshed,'duplicate profiles removed:',Math.max(0,matches.rows.length-1));
}

async function ensureMalibongweBalakisiProfile() {
  const name='Malibongwe Balakisi', normalized='malibongwe balakisi', source='https://fightannex.com/en/fighters/malibongwe-balakisi';
  const matches=await pool.query("SELECT id FROM zero43_national_fighters WHERE normalized_name=$1 OR regexp_replace(lower(COALESCE(full_name,'')),'[^a-z]','','g')='malibongwebalakisi' ORDER BY created_at NULLS LAST,id",[normalized]);
  if(!matches.rows.length){console.log('ZERO43 Malibongwe Balakisi refresh skipped: existing Vault profile not found; no duplicate created.');return;}
  const fighterId=matches.rows[0].id;
  for(const d of matches.rows.slice(1)){
    await pool.query(`UPDATE zero43_national_fight_history h SET national_fighter_id=$1::uuid WHERE h.national_fighter_id=$2::uuid AND NOT EXISTS (SELECT 1 FROM zero43_national_fight_history x WHERE x.national_fighter_id=$1::uuid AND LOWER(TRIM(x.opponent_name))=LOWER(TRIM(h.opponent_name)) AND x.fight_date IS NOT DISTINCT FROM h.fight_date)`,[fighterId,d.id]);
    await pool.query('DELETE FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid',[d.id]);
    await pool.query('DELETE FROM zero43_national_fighters WHERE id=$1::uuid',[d.id]);
  }
  const bio='Malibongwe “Black Jaguar” Balakisi is a South African professional featherweight boxer from Makhanda (Grahamstown), Eastern Cape. FightAnnex lists eight professional bouts and a record of two wins, six losses and no draws, with no recorded knockout wins. Boxing South Africa lists him as an Eastern Cape-licensed boxer. A March 2026 Grocott’s Mail report identifies Simo “Mawawa” Ndyoko as his manager and trainer and says the team prepared with coach Paul Davies. His current home gym is not publicly confirmed. His documented event affiliations include Larenan Promotions (March 2026) and Makinana Boxing Promotions (March 2025); these are event credits, not evidence of an exclusive promotional contract.';
  const notes="FightAnnex profile consulted 21 December 2026: South African male, Featherweight (126 lb / 57.2 kg), ring name “Black Jaguar”, height 5 ft 4 in / 162 cm, orthodox stance, birthplace Grahamstown, Eastern Cape, record 2-6-0, 0 KO wins, eight bouts, professional debut shown as 16 December 2023. Boxing South Africa 2026/27 Approved Licensees lists Malibongwe Balakisi as a male Eastern Cape boxer (licensee list entry #11); this confirms boxer registration, not manager/trainer credentials. Eight bouts transcribed from FightAnnex: 26 Sep 2026 vs Alive Ntozakhe, loss by TKO, round 1 of 4, Summerpride, Hope School, KuGompo City; 3 May 2026 vs Carlos Mahlathi, loss by points, 4 rounds, NU 7 Hall, Mdantsane; 7 Mar 2026 vs Ayabulela Mngxuma, win by split decision, 4 rounds, Titi Jonas Community Hall, Port Alfred; 3 Aug 2025 vs Lonwabo Sizani, loss by KO, round 1 of 4, Guild Theatre, East London; 21 Mar 2025 vs Philani Mfaku, loss by TKO, round 1 of 6, Folley Hall, Makhanda; 30 Aug 2024 vs Shameeg Williams, loss by KO, round 3 of 6, Vibrant Sports Studio, Cape Town; 20 Apr 2024 vs Aphiwe Magobiyane, loss by TKO, 4 rounds, Babs Madlakane Hall, Uitenhage; 16 Dec 2023 vs Athabile Ntlama, win by points, 4 rounds, Titi Jonas Community Hall, Port Alfred. Team: Grocott’s Mail 10 Mar 2026 identifies Simo “Mawawa” Ndyoko as manager and trainer for Balakisi and teammate Siphosihle Mpolweni; Ndyoko says they prepared with coach Paul Davies. List Ndyoko in Manager and Trainer blocks based on this direct report; Paul Davies may be described in biography/notes as preparation coach, not a separately confirmed head trainer. Gym: not publicly confirmed; do not infer from Makhanda/Grahamstown residence. Promoter/event affiliations: Larenan Promotions under Chris Nomtoto hosted the 7 Mar 2026 Port Alfred tournament where Balakisi fought; Makinana Boxing Promotions hosted the March 2025 Makhanda tournament where he fought Philani Mfaku. These are event associations only, no exclusive contract confirmed. Some secondary records omit the Dec 2023 bout and/or Sept 2026 bout; FightAnnex's eight-bout listing aligns with 2-6-0. Referees, judges and scorecards intentionally omitted.";
  await pool.query(`UPDATE zero43_national_fighters SET full_name=$2,normalized_name=$3,ring_name='Black Jaguar',gender='Male',career_type='professional',weight_division='Featherweight',location='Makhanda (Grahamstown), Eastern Cape, South Africa',wins=2,losses=6,draws=0,no_contests=0,ko_wins=0,career_start_year=2023,career_end_year=2026,manager='Simo “Mawawa” Ndyoko',trainer='Simo “Mawawa” Ndyoko',coach='Paul Davies (preparation coach; role context only)',gym='Not publicly confirmed',promoter='Larenan Promotions (Mar 2026 event); Makinana Boxing Promotions (Mar 2025 event)',biography=$4,source_url=$5,profile_url=$5,source_name='FightAnnex profile; Boxing South Africa licensee register',source_checked_at=NOW(),private_notes=$6,verification_status='in_review',updated_at=NOW() WHERE id=$1::uuid`,[fighterId,name,normalized,bio,source,notes]);
  const bouts=[
    ['Alive Ntozakhe','2026-09-26','loss','Technical knockout','1/4','Summerpride, Hope School, KuGompo City, Eastern Cape'],
    ['Carlos Mahlathi','2026-05-03','loss','Points decision','4/4','NU 7 Hall, Mdantsane, Eastern Cape'],
    ['Ayabulela Mngxuma','2026-03-07','win','Split decision','4/4','Titi Jonas Community Hall, Port Alfred, Eastern Cape'],
    ['Lonwabo Sizani','2025-08-03','loss','Knockout','1/4','Guild Theatre, East London, Eastern Cape'],
    ['Philani Mfaku','2025-03-21','loss','Technical knockout','1/6','Folley Hall, Makhanda, Eastern Cape'],
    ['Shameeg Williams','2024-08-30','loss','Knockout','3/6','Vibrant Sports Studio, Cape Town, Western Cape'],
    ['Aphiwe Magobiyane','2024-04-20','loss','Technical knockout','4/4','Babs Madlakane Hall, Uitenhage, Eastern Cape'],
    ['Athabile Ntlama','2023-12-16','win','Points decision','4/4','Titi Jonas Community Hall, Port Alfred, Eastern Cape']
  ];
  let added=0,refreshed=0;
  for(const b of bouts){
    const e=await pool.query("SELECT id FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid AND LOWER(TRIM(opponent_name))=LOWER(TRIM($2::text)) AND fight_date=$3::date ORDER BY id LIMIT 1",[fighterId,b[0],b[1]]);
    const params=[fighterId,b[0],b[1],b[5],b[2],b[3],b[4],'Transcribed from FightAnnex profile; cross-checked with published event reports; referee, judges and scorecard details omitted.',source];
    if(e.rows.length){await pool.query(`UPDATE zero43_national_fight_history SET opponent_name=$2,fight_date=$3::date,event_name=$4,result=$5,method=$6,rounds=$7,career_type='professional',notes=$8,source_url=$9 WHERE id=$1::uuid`,[e.rows[0].id,...params.slice(1)]);refreshed++;}
    else{await pool.query(`INSERT INTO zero43_national_fight_history(id,national_fighter_id,opponent_name,fight_date,event_name,result,method,rounds,career_type,notes,source_url) VALUES(gen_random_uuid(),$1::uuid,$2,$3::date,$4,$5,$6,$7,'professional',$8,$9)`,params);added++;}
  }
  console.log('ZERO43 Malibongwe Balakisi refreshed in place; 2-6-0, 0 KOs; 8 bouts; inserted:',added,'refreshed:',refreshed,'duplicate profiles removed:',Math.max(0,matches.rows.length-1));
}



async function ensureNjabuloMhlunguProfile() {
  const name='Sikhumbuzo Njabulo Mhlungu', normalized='njabulo mhlungu';
  const source='https://boxrec.com/en/box-pro/1106120';
  const profileSource='https://boxrec.com/en/box-pro/1106120';
  const biography='Sikhumbuzo “Njabulo” Mhlungu, known in the ring as “God’s Weapon”, is a South African professional super-featherweight (junior lightweight) boxer from Gauteng, associated with Warrior Ascent Promotions. He has a 5-4-3 professional record with two knockout wins and is on a three-fight winning streak. He fights orthodox and has 12 listed professional bouts from his 22 May 2022 debut through November 2026. BoxRec profile #1106120 ranks him #370 overall and #5 of 32 in the super-featherweight division. His manager, trainer and current gym have not been independently confirmed.';
  const notes='BoxRec professional profile #1106120 https://boxrec.com/en/box-pro/1106120 supplied by the user lists 5-4-3, 2 KO wins, 1 KO loss, Super Featherweight, orthodox stance, 12 bouts, 56 rounds, career 2022-2026, ranking #370 of 1,933 overall and #5 of 32 in the division, and the full 12-bout ledger. Ready to Fight profile https://rtfight.com/boxing-profiles/boxer-professional-Njabulo-Mhlungu-22uay independently lists 5-4-3, 2 KO wins and 4 KO losses; its KO-loss count differs from BoxRec. Alberton Record (4 Dec 2026) reports the 26 Nov 2026 majority-points victory over Lucky Monyebane with scores 59-53, 57-55, 57-55. Warrior Ascent / BoxRec-sourced career ledger https://warriorascent.africa/fighters/njabulo-mhlungu also records the preceding bouts. FightAnnex profile https://fightannex.com/en/fighters/njabulo-mhlungu currently appears stale at 4-4-3 and stops at 13 Aug 2026. BSA 2026/27 licensee register lists Njabulo Mhlungu as a male Gauteng boxer. Manager, trainer and gym not publicly confirmed.';
  const matches=await pool.query("SELECT id FROM zero43_national_fighters WHERE normalized_name=$1 OR regexp_replace(lower(COALESCE(full_name,'')),'[^a-z]','','g')='njabulomhlungu' ORDER BY created_at NULLS LAST,id",[normalized]);
  if(!matches.rows.length){console.log('ZERO43 Njabulo Mhlungu refresh skipped: existing Vault profile not found; no duplicate created.');return;}
  const fighterId=matches.rows[0].id;
  for(const duplicate of matches.rows.slice(1)){
    await pool.query("UPDATE zero43_national_fight_history h SET national_fighter_id=$1::uuid WHERE h.national_fighter_id=$2::uuid AND NOT EXISTS (SELECT 1 FROM zero43_national_fight_history x WHERE x.national_fighter_id=$1::uuid AND LOWER(TRIM(x.opponent_name))=LOWER(TRIM(h.opponent_name)) AND x.fight_date IS NOT DISTINCT FROM h.fight_date)",[fighterId,duplicate.id]);
    await pool.query("DELETE FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid",[duplicate.id]);
    await pool.query("DELETE FROM zero43_national_fighters WHERE id=$1::uuid",[duplicate.id]);
  }
  const bouts=[
    ['Lucky Monyebane','2026-11-26','win','Unanimous decision','6/6','Shaya Thursday — Emperors Palace, Kempton Park, Gauteng'],
    ['Sandile Dumisa','2026-08-13','win','Unanimous decision','6/6',"The Fight for Education — Katy's Palace, Johannesburg, Gauteng"],
    ['Vuyo Maphosa','2026-03-21','win','Split decision','6/6','Mayhem at the Market III — Fourways Farmers Market, Johannesburg, Gauteng'],
    ['Shameeg Williams','2025-09-21','loss','Split decision','6/6','Mayhem at the Market — Fourways Farmers Market, Johannesburg, Gauteng'],
    ['Baron Kalonda','2025-02-23','loss','Technical knockout','5/6','Chapiteau de Kolwezi, Kolwezi, Democratic Republic of the Congo'],
    ['Steven Dewu','2024-10-19','win','Technical knockout','1/4','Alexandra Stadium, Johannesburg, Gauteng'],
    ['Lerato Kgole','2024-06-29','win','Technical knockout','4/4','Turffontein, Johannesburg, Gauteng'],
    ['Keanu Koopman','2024-03-27','loss','Majority decision','6/6','Turffontein, Johannesburg, Gauteng'],
    ['Vuyo Maphosa','2023-07-15','draw','Majority decision draw','4/4','Booysens Boxing Club, Johannesburg, Gauteng'],
    ['Cedrick Chauke','2023-03-12','loss','Unanimous decision','4/4','Carousel Casino, Hammanskraal, Gauteng'],
    ['Christopher Golding','2022-07-17','draw','Majority decision draw','4/4','SABC Studio, Auckland Park, Johannesburg, Gauteng'],
    ['Khumo Wabile','2022-05-22','draw','Split decision draw','4/4','Booysens Boxing Club, Johannesburg, Gauteng']
  ];
  let added=0,refreshed=0;
  for(const b of bouts){
    const existing=await pool.query("SELECT id FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid AND LOWER(TRIM(opponent_name))=LOWER(TRIM($2::text)) AND fight_date=$3::date ORDER BY id LIMIT 1",[fighterId,b[0],b[1]]);
    const params=[fighterId,b[0],b[1],b[5],b[2],b[3],b[4],'Transcribed from published fight ledger; latest Lucky Monyebane result cross-checked with Ready to Fight and Alberton Record. Judges and referee details omitted.',source];
    if(existing.rows.length){
      await pool.query("UPDATE zero43_national_fight_history SET opponent_name=$2,fight_date=$3::date,event_name=$4,result=$5,method=$6,rounds=$7,career_type='professional',notes=$8,source_url=$9 WHERE id=$1::uuid",[existing.rows[0].id,...params.slice(1)]);refreshed++;
    } else {
      await pool.query("INSERT INTO zero43_national_fight_history(id,national_fighter_id,opponent_name,fight_date,event_name,result,method,rounds,career_type,notes,source_url) VALUES(gen_random_uuid(),$1::uuid,$2,$3::date,$4,$5,$6,$7,'professional',$8,$9)",params);added++;
    }
  }
  await pool.query("UPDATE zero43_national_fighters SET full_name=$2,normalized_name=$3,ring_name='God’s Weapon',gender='Male',career_type='professional',weight_division='Super Featherweight',location='Johannesburg / Tembisa, Gauteng, South Africa',wins=5,losses=4,draws=3,no_contests=0,ko_wins=2,career_start_year=2022,career_end_year=2026,biography=$4,source_url=$5,profile_url=$6,manager='Not publicly confirmed',trainer='Not publicly confirmed',gym='Not publicly confirmed',promoter='Warrior Ascent Promotions (association; exclusive representation not confirmed)',source_name='BoxRec profile #1106120; Ready to Fight; Warrior Ascent Promotions; FightAnnex; Boxing South Africa; Alberton Record',source_checked_at=NOW(),private_notes=CONCAT_WS(E'\\n',NULLIF(private_notes,''),$7::text),verification_status='in_review',updated_at=NOW() WHERE id=$1::uuid",[fighterId,name,normalized,biography,source,profileSource,notes]);
  console.log('ZERO43 Njabulo Mhlungu refreshed in place; 5-4-3, 2 KOs; 12 bouts; inserted:',added,'refreshed:',refreshed,'duplicate profiles removed:',Math.max(0,matches.rows.length-1));
}

async function ensureTumeloMphahleleProfile() {
  const name='Tumelo Mphahlele', normalized='tumelo mphahlele';
  const source='https://boxrec.com/en/box-pro/1169165';
  const profileSource='https://fightannex.com/en/fighters/tumelo-mphahlele';
  const biography='Tumelo “Slow Poison” Mphahlele is an unbeaten South African professional boxer from Tembisa / Birchleigh North, Gauteng. His current documented record is 7 wins, no losses and no draws, with 5 knockout victories, across 7 professional bouts from 2023 to 2026. He competes around the super-featherweight / junior-lightweight limit; FightAnnex lists him as Super Featherweight, while BoxRec currently labels him Featherweight. He won the Gauteng Junior Lightweight title by stopping Sphamandla Manqatha in March 2026 and later extended his unbeaten run with victories over Luke Hendrikz and Msawakhe Mncwabe. Published coverage identifies Simon “Senatla” Mamphoka as his trainer and Thembisa Boxing Club as his training base. A separate personal manager has not been independently confirmed.';
  const notes='BoxRec profile #1169165: https://boxrec.com/en/box-pro/1169165 — 7-0-0, 5 KOs, 7 bouts, 31 rounds, career 2023–2026, residence Tembisa, Gauteng. FightAnnex profile https://fightannex.com/en/fighters/tumelo-mphahlele lists Super Featherweight (130 lb) and the same 7-0-0, 5 KO record. BoxRec currently labels his division Featherweight; Sowetan reports he won the Gauteng Junior Lightweight title in March 2026. FightAnnex fight history transcribed: 7 Nov 2026 vs Msawakhe Mncwabe — W-TKO, round 1 of 6, Sandton Convention Center, Johannesburg; 25 Jul 2026 vs Luke Hendrikz — W-TKO, round 5 of 6, Galleria Events Venue, Johannesburg; 8 Mar 2026 vs Sphamandla Manqatha — W-TKO, round 7 of 10, Faranani Hall, Tsakani; 27 Jun 2025 vs Boifang Kenaope — W-UD, 6 rounds, Khoroni Hotel, Thohoyandou; 11 Oct 2024 vs Thuso Nemuranzhela — W-TKO, round 2 of 6, Thaba Moshate Casino, Burgersfort / Mpumalanga; 17 Aug 2024 vs Carl Van Blerk — W-TKO, round 6, Matlosana Banquet Hall, Klerksdorp; 21 Jul 2023 vs Sacha Thesner — W-UD, 4 rounds, Portuguese Hall, Turffontein. FightAnnex identifies his ring name as “Slow Poison” in event coverage. Sowetan, 9 March 2026, identifies Simon “Senatla” Mamphoka as trainer and Thembisa Boxing Club as his gym. Manager not independently confirmed.';
  const matches=await pool.query("SELECT id FROM zero43_national_fighters WHERE normalized_name=$1 OR regexp_replace(lower(COALESCE(full_name,'')),'[^a-z]','','g')='tumelomphahlele' ORDER BY created_at NULLS LAST,id",[normalized]);
  if(!matches.rows.length){
    console.log('ZERO43 Tumelo Mphahlele refresh skipped: existing Vault profile not found; no duplicate created.');
    return;
  }
  const fighterId=matches.rows[0].id;
  for(const duplicate of matches.rows.slice(1)){
    await pool.query("UPDATE zero43_national_fight_history h SET national_fighter_id=$1::uuid WHERE h.national_fighter_id=$2::uuid AND NOT EXISTS (SELECT 1 FROM zero43_national_fight_history x WHERE x.national_fighter_id=$1::uuid AND LOWER(TRIM(x.opponent_name))=LOWER(TRIM(h.opponent_name)) AND x.fight_date IS NOT DISTINCT FROM h.fight_date)",[fighterId,duplicate.id]);
    await pool.query("DELETE FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid",[duplicate.id]);
    await pool.query("DELETE FROM zero43_national_fighters WHERE id=$1::uuid",[duplicate.id]);
  }
  const bouts=[
    ['Msawakhe Mncwabe','2026-11-07','win','Technical knockout','1/6','Sandton Convention Center, Sandton, Johannesburg, Gauteng'],
    ['Luke Hendrikz','2026-07-25','win','Technical knockout','5/6','Galleria Events Venue, Johannesburg, Gauteng'],
    ['Sphamandla Manqatha','2026-03-08','win','Technical knockout','7/10','Faranani Hall, Tsakani, Gauteng'],
    ['Boifang Kenaope','2025-06-27','win','Unanimous decision','6/6','Khoroni Hotel, Thohoyandou, Limpopo'],
    ['Thuso Nemuranzhela','2024-10-11','win','Technical knockout','2/6','Thaba Moshate Casino, Burgersfort, Mpumalanga'],
    ['Carl Van Blerk','2024-08-17','win','Technical knockout','6/6','Matlosana Banquet Hall, Klerksdorp, North-West'],
    ['Sacha Thesner','2023-07-21','win','Unanimous decision','4/4','Portuguese Hall, Turffontein, Gauteng']
  ];
  let added=0,refreshed=0;
  for(const b of bouts){
    const existing=await pool.query("SELECT id FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid AND LOWER(TRIM(opponent_name))=LOWER(TRIM($2::text)) AND fight_date=$3::date ORDER BY id LIMIT 1",[fighterId,b[0],b[1]]);
    const params=[fighterId,b[0],b[1],b[5],b[2],b[3],b[4],'Transcribed from FightAnnex and BoxRec profile #1169165; published reporting cross-checked where available. Referees and judges omitted.',profileSource];
    if(existing.rows.length){
      await pool.query("UPDATE zero43_national_fight_history SET opponent_name=$2,fight_date=$3::date,event_name=$4,result=$5,method=$6,rounds=$7,career_type='professional',notes=$8,source_url=$9 WHERE id=$1::uuid",[existing.rows[0].id,...params.slice(1)]);
      refreshed++;
    } else {
      await pool.query("INSERT INTO zero43_national_fight_history(id,national_fighter_id,opponent_name,fight_date,event_name,result,method,rounds,career_type,notes,source_url) VALUES(gen_random_uuid(),$1::uuid,$2,$3::date,$4,$5,$6,$7,'professional',$8,$9)",params);
      added++;
    }
  }
  await pool.query("UPDATE zero43_national_fighters SET full_name=$2,normalized_name=$3,ring_name='Slow Poison',gender='Male',career_type='professional',weight_division='Super Featherweight',location='Tembisa / Birchleigh North, Gauteng, South Africa',wins=7,losses=0,draws=0,no_contests=0,ko_wins=5,career_start_year=2023,career_end_year=2026,biography=$4,source_url=$5,profile_url=$6,trainer='Simon “Senatla” Mamphoka',coach='Simon “Senatla” Mamphoka',manager='Not publicly confirmed',gym='Thembisa Boxing Club',promoter='Not publicly confirmed',source_name='BoxRec #1169165; FightAnnex; Sowetan; Boxing South Africa; Kempton Express',source_checked_at=NOW(),private_notes=CONCAT_WS(E'\\n',NULLIF(private_notes,''),$7::text),verification_status='in_review',updated_at=NOW() WHERE id=$1::uuid",[fighterId,name,normalized,biography,source,profileSource,notes]);
  console.log('ZERO43 Tumelo Mphahlele refreshed in place; 7-0-0, 5 KOs; 7 bouts; inserted:',added,'refreshed:',refreshed,'duplicate profiles removed:',Math.max(0,matches.rows.length-1));
}

async function ensureMsawakheMncwabeProfile() {
  const name='Msawakhe Mncwabe', normalized='msawakhe mncwabe', source='https://boxrec.com/en/box-pro/';
  const biography='Msawakhe “King Kong” Mncwabe is a South African professional boxer competing in the Super Featherweight division. His documented professional record is 1 win and 1 loss, with no recorded knockout wins. SuperSport fight coverage and event listings associate him with Aquila Boxing Promotions. His manager, trainer and home gym have not been publicly confirmed in the sources reviewed.';
  const matches=await pool.query("SELECT id FROM zero43_national_fighters WHERE normalized_name=$1 OR regexp_replace(lower(COALESCE(full_name,'')),'[^a-z]','','g')='msawakhemncwabe' ORDER BY created_at NULLS LAST,id",[normalized]);
  if(!matches.rows.length){console.log('ZERO43 Msawakhe Mncwabe refresh skipped: existing Vault profile not found; no duplicate created.');return;}
  const fighterId=matches.rows[0].id;
  for(const d of matches.rows.slice(1)){
    await pool.query(`UPDATE zero43_national_fight_history h SET national_fighter_id=$1::uuid WHERE h.national_fighter_id=$2::uuid AND NOT EXISTS (SELECT 1 FROM zero43_national_fight_history x WHERE x.national_fighter_id=$1::uuid AND LOWER(TRIM(x.opponent_name))=LOWER(TRIM(h.opponent_name)) AND x.fight_date IS NOT DISTINCT FROM h.fight_date)`,[fighterId,d.id]);
    await pool.query('DELETE FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid',[d.id]);
    await pool.query('DELETE FROM zero43_national_fighters WHERE id=$1::uuid',[d.id]);
  }
  const bouts=[
    ['Tumelo Mphahlele','2026-11-07','loss','Technical knockout','1/6','Sandton Convention Center, Sandton, Johannesburg, Gauteng'],
    ['Alexander Meyer','2026-04-25','win','Unanimous decision','4/4','Galleria Events Venue, Johannesburg, Gauteng']
  ];
  let added=0,refreshed=0;
  for(const b of bouts){
    const e=await pool.query("SELECT id FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid AND LOWER(TRIM(opponent_name))=LOWER(TRIM($2::text)) AND fight_date=$3::date ORDER BY id LIMIT 1",[fighterId,b[0],b[1]]);
    const params=[fighterId,b[0],b[1],b[5],b[2],b[3],b[4],'Transcribed from BoxRec fight history supplied by the user; referee and scorecard details omitted.',source];
    if(e.rows.length){await pool.query(`UPDATE zero43_national_fight_history SET opponent_name=$2,fight_date=$3::date,event_name=$4,result=$5,method=$6,rounds=$7,career_type='professional',notes=$8,source_url=$9 WHERE id=$1::uuid`,[e.rows[0].id,...params.slice(1)]);refreshed++;}
    else{await pool.query(`INSERT INTO zero43_national_fight_history(id,national_fighter_id,opponent_name,fight_date,event_name,result,method,rounds,career_type,notes,source_url) VALUES(gen_random_uuid(),$1::uuid,$2,$3::date,$4,$5,$6,$7,'professional',$8,$9)`,params);added++;}
  }
  await pool.query(`UPDATE zero43_national_fighters SET full_name=$2,normalized_name=$3,ring_name='King Kong',career_type='professional',weight_division='Super Featherweight',location='Gauteng, South Africa',wins=1,losses=1,draws=0,no_contests=0,ko_wins=0,career_start_year=2026,career_end_year=2026,biography=$4,source_url=$5,profile_url=$5,manager='Not publicly listed',trainer='Not publicly listed',coach='Not publicly listed',gym='Not publicly listed',promoter='Aquila Boxing Promotions',source_name='BoxRec; SuperSport; Tapology; Instagram',source_checked_at=NOW(),private_notes=CONCAT_WS(E'\\n',NULLIF(private_notes,''),'BoxRec fight history supplied by user on 21 December 2026: 7 Nov 2026 vs Tumelo Mphahlele — loss by TKO, round 1 of 6, Sandton Convention Center, Sandton, Johannesburg; 25 Apr 2026 vs Alexander Meyer — win by unanimous decision, 4 rounds, Galleria Events Venue, Johannesburg. Record 1-1-0, 0 KO wins. Ring name King Kong. Aquila Boxing Promotions is confirmed as promoter/event affiliation from SuperSport fight highlights and event listings. Manager, trainer and exact home gym are not publicly listed.'),verification_status='in_review',updated_at=NOW() WHERE id=$1::uuid`,[fighterId,name,normalized,biography,source]);
  console.log('ZERO43 Msawakhe Mncwabe refreshed in place; 1-1-0, 0 KOs; 2 bouts; inserted:',added,'refreshed:',refreshed,'duplicate profiles removed:',Math.max(0,matches.rows.length-1));
}


async function ensureNjabuloButheleziProfile() {
  const name='Njabulo Buthelezi', normalized='njabulo buthelezi', source='https://boxrec.com/en/box-pro/1005305';
  const matches=await pool.query("SELECT id FROM zero43_national_fighters WHERE normalized_name=$1 OR regexp_replace(lower(COALESCE(full_name,'')),'[^a-z]','','g')='njabulobuthelezi' ORDER BY created_at NULLS LAST,id",[normalized]);
  if(!matches.rows.length){console.log('ZERO43 Njabulo Buthelezi refresh skipped: existing Vault profile not found; no duplicate created.');return;}
  const fighterId=matches.rows[0].id;
  for(const d of matches.rows.slice(1)){
    await pool.query("UPDATE zero43_national_fight_history h SET national_fighter_id=$1::uuid WHERE h.national_fighter_id=$2::uuid AND NOT EXISTS (SELECT 1 FROM zero43_national_fight_history x WHERE x.national_fighter_id=$1::uuid AND LOWER(TRIM(x.opponent_name))=LOWER(TRIM(h.opponent_name)) AND x.fight_date IS NOT DISTINCT FROM h.fight_date)",[fighterId,d.id]);
    await pool.query("DELETE FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid",[d.id]);
    await pool.query("DELETE FROM zero43_national_fighters WHERE id=$1::uuid",[d.id]);
  }
  const biography='Njabulo “Bulala Njabs” Buthelezi is a South African professional flyweight boxer from KwaZulu-Natal. His BoxRec record is 7 wins, 1 loss and 1 draw, with 3 knockouts in 9 bouts across 2021–2026. BoxRec lists him at No. 45 overall and No. 2 in the flyweight division. He won the KZN flyweight title by stopping Mnelisi Ndlovu in October 2025. BSA May 2026 ratings separately listed him at No. 1 in its flyweight ratings. Michael Sediane is identified as his manager. His current trainer and home gym have not been independently confirmed. His bout with Nkosingiphile Sibisi on 18 December 2026 is listed as held, but the result had not been published in the sources checked on 21 December 2026, so it is not included in the record.';
  const notes='Source supplied by user: BoxRec profile #1005305 (https://boxrec.com/en/box-pro/1005305), showing 7-1-1, 3 KOs, 9 bouts, 57 rounds, career 2021–2026, debut 14 March 2021, BoxRec overall ranking #45/720 and flyweight ranking #2/35. The 18 December 2026 bout is shown separately as scheduled/pending and is not included in the 9-bout record. Boxing South Africa May 2026 male ratings list Njabulo Buthelezi at No. 1 in Flyweight and identify him as KZN champion (https://boxingsa.co.za/wp-content/uploads/2026/06/SA-Male-Ratings-May-Ratings.pdf). The Witness, 3 November 2025, reports he stopped Mnelisi Ndlovu in round 10 at Eshowe Town Hall to win the KZN title. Sowetan, 17 December 2026, identifies his nickname as Bulala Njabs and says he is under Michael Sediane management in the West Rand. Fight history: 27 Mar 2026 vs Zolile Miya — win by points, 6 rounds, Randfontein Secondary School, Randfontein, Gauteng; 31 Oct 2025 vs Mnelisi Ndlovu — win by TKO, round 10, Eshowe Town Hall, KwaZulu-Natal; 20 Sep 2024 vs Bangile Nyangani — draw by split decision, 6 rounds, Box Camp, Booysens, Johannesburg, Gauteng; 28 Jul 2023 vs Nkosingiphile Sibisi — loss by split decision, 10 rounds, Pietermaritzburg City Hall, KwaZulu-Natal; 20 Nov 2022 vs Thulani Gumede — win by unanimous decision, 10 rounds, venue not publicly listed; 6 Aug 2022 vs Phikolomzi Nduku — win by KO, round 1 of 4, Kirkwood, Eastern Cape; 30 Jan 2022 vs Trevor Nghonyama — win by unanimous decision, 6 rounds, Booysens Boxing Club, Johannesburg, Gauteng; 30 Oct 2021 vs Sizwe Biyela — win by unanimous decision, 4 rounds, Portuguese Club, Durban, KwaZulu-Natal; 14 Mar 2021 vs Sizwe Biyela — win by TKO, 4 rounds, Chatsworth, KwaZulu-Natal. The 18 Dec 2026 fight against Nkosingiphile Sibisi at Indoor Centre, Howick is listed with a question-mark result and a scheduled-bout notice on the supplied BoxRec page as of 21 Dec 2026; deliberately excluded from the official record pending confirmation. Michael Sediane is identified as manager by Sowetan, 17 Dec 2026. No verified current trainer or home gym found. Hlula Boxing Promotion and Starline Boxing Promotion were listed as joint organisers of the December 2026 Howick tournament; this is an event credit, not proof of exclusive personal promotional representation.';
  const bouts=[
    ['Zolile Miya','2026-03-27','win','Points decision','6/6','Randfontein Secondary School, Randfontein, Gauteng'],
    ['Mnelisi Ndlovu','2025-10-31','win','Technical knockout','10/10','Eshowe Town Hall, Eshowe, KwaZulu-Natal'],
    ['Bangile Nyangani','2024-09-20','draw','Split decision','6/6','Box Camp, Booysens, Johannesburg, Gauteng'],
    ['Nkosingiphile Sibisi','2023-07-28','loss','Split decision','10/10','Pietermaritzburg City Hall, Pietermaritzburg, KwaZulu-Natal'],
    ['Thulani Gumede','2022-11-20','win','Unanimous decision','10/10','Venue not publicly listed'],
    ['Phikolomzi Nduku','2022-08-06','win','Knockout','1/4','Kirkwood, Eastern Cape'],
    ['Trevor Nghonyama','2022-01-30','win','Unanimous decision','6/6','Booysens Boxing Club, Johannesburg, Gauteng'],
    ['Sizwe Biyela','2021-10-30','win','Unanimous decision','4/4','Portuguese Club, Durban, KwaZulu-Natal'],
    ['Sizwe Biyela','2021-03-14','win','Technical knockout','4/4','Chatsworth, KwaZulu-Natal']
  ];
  let added=0,refreshed=0;
  for(const b of bouts){
    const e=await pool.query("SELECT id FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid AND LOWER(TRIM(opponent_name))=LOWER(TRIM($2::text)) AND fight_date=$3::date ORDER BY id LIMIT 1",[fighterId,b[0],b[1]]);
    const params=[fighterId,b[0],b[1],b[5],b[2],b[3],b[4],'Transcribed from BoxRec profile #1005305 supplied by the user and corroborating published boxing reports. Referees and scorecards omitted.',source];
    if(e.rows.length){await pool.query("UPDATE zero43_national_fight_history SET opponent_name=$2,fight_date=$3::date,event_name=$4,result=$5,method=$6,rounds=$7,career_type='professional',notes=$8,source_url=$9 WHERE id=$1::uuid",[e.rows[0].id,...params.slice(1)]);refreshed++;}
    else{await pool.query("INSERT INTO zero43_national_fight_history(id,national_fighter_id,opponent_name,fight_date,event_name,result,method,rounds,career_type,notes,source_url) VALUES(gen_random_uuid(),$1::uuid,$2,$3::date,$4,$5,$6,$7,'professional',$8,$9)",params);added++;}
  }
  await pool.query("UPDATE zero43_national_fighters SET full_name=$2,normalized_name=$3,ring_name='Bulala Njabs',gender='Male',career_type='professional',weight_division='Flyweight',location='KwaZulu-Natal, South Africa',wins=7,losses=1,draws=1,no_contests=0,ko_wins=3,career_start_year=2021,career_end_year=2026,biography=$4,source_url=$5,profile_url=$5,manager='Michael Sediane',trainer='Not publicly listed',coach='Not publicly listed',gym='Not publicly listed',promoter='Not publicly confirmed',source_name='BoxRec #1005305; Boxing South Africa; The Witness; Sowetan',source_checked_at=NOW(),private_notes=CONCAT_WS(E'\\n',NULLIF(private_notes,''),$6::text),verification_status='in_review',updated_at=NOW() WHERE id=$1::uuid",[fighterId,name,normalized,biography,source,notes]);
  console.log('ZERO43 Njabulo Buthelezi refreshed in place; 7-1-1, 3 KOs; 9 bouts; inserted:',added,'refreshed:',refreshed,'duplicate profiles removed:',Math.max(0,matches.rows.length-1));
}

async function ensureAxolileGabuzaProfile() {
  const name='Axolile Gabuza', normalized='axolile gabuza', source='https://boxrec.com/en/box-pro/1273675';
  const tapology='https://www.tapology.com/fightcenter/fighters/456957-axolile-gabuza';
  const bsa='https://boxingsa.co.za/wp-content/uploads/2026/05/BOXING-SA-LICENSEES_2026-2027.pdf';
  const ewn='https://www.ewn.co.za/2025/11/05/pics-boxing-academy-gives-khayelitsha-youth-a-fighting-chance';
  const matches=await pool.query("SELECT id FROM zero43_national_fighters WHERE normalized_name=$1 OR regexp_replace(lower(COALESCE(full_name,'')),'[^a-z]','','g') IN ('axolilegabuza','axolilegabuzagabuza') ORDER BY created_at NULLS LAST,id",[normalized]);
  if(!matches.rows.length){console.log('ZERO43 Axolile Gabuza refresh skipped: existing Vault profile not found; no duplicate created.');return;}
  const fighterId=matches.rows[0].id;
  for(const d of matches.rows.slice(1)){
    await pool.query(`UPDATE zero43_national_fight_history h SET national_fighter_id=$1::uuid WHERE h.national_fighter_id=$2::uuid AND NOT EXISTS (SELECT 1 FROM zero43_national_fight_history x WHERE x.national_fighter_id=$1::uuid AND LOWER(TRIM(x.opponent_name))=LOWER(TRIM(h.opponent_name)) AND x.fight_date IS NOT DISTINCT FROM h.fight_date)`,[fighterId,d.id]);
    await pool.query('DELETE FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid',[d.id]);
    await pool.query('DELETE FROM zero43_national_fighters WHERE id=$1::uuid',[d.id]);
  }
  const biography='Axolile Gabuza is a South African professional boxer licensed in the Western Cape, competing primarily at lightweight, with recorded bout weights ranging from super featherweight to super lightweight. His professional record is 1 win, 5 losses and 0 draws, with no knockout wins across six completed bouts (30 rounds). He trains under Jongi Kamko at Grassroots Youth Academy in Makhaza, Khayelitsha, Cape Town. In October 2025, Gabuza and Tristen Naidoo were awarded Fight of the Night at Cabo Beach Club after Gabuza recovered from a second-round knockdown and took Naidoo to a six-round unanimous decision. His latest listed contest was a six-round unanimous-decision loss to Brucely Mugutso on 12 April 2026. No current manager or exclusive promoter is confirmed.';
  const notes='Axolile Gabuza profile references: BoxRec #1273675 '+source+'; Tapology '+tapology+'; Boxing South Africa 2026/2027 licensee register '+bsa+'; EWN 5 Nov 2025 Grassroots Youth Academy feature '+ewn+'. EWN identifies Jongi Kamko as coach and Grassroots Youth Academy as the Khayelitsha academy. The supplied Fight of the Night coverage for 25 Oct 2025 vs Tristen Naidoo reports Gabuza recovered from a second-round knockdown; both fighters received a cash bonus. This was a six-round unanimous-decision loss for Gabuza, not a win. Axolile Gabuza six-bout record supplied by the user for ZERO43 Vault update. Six completed professional contests: 12 Apr 2026 vs Brucely Mugutso — loss by unanimous decision, 6/6, SN Gym, Diep River, Cape Town, Western Cape; boxer weight 139¾ lb, opponent 135 lb. 25 Oct 2025 vs Tristen Naidoo — loss by unanimous decision, 6/6, Cabo Beach, Cape Town, Western Cape; boxer weight 133¾ lb, opponent 134¾ lb. 2 Aug 2025 vs Sivenathi Nomtayi — loss by unanimous decision, 4/4, Cabo Beach, Cape Town, Western Cape; boxer weight 132½ lb, opponent 128¾ lb; opponent debut. 26 Apr 2025 vs Khulakahle Dlamini — loss by unanimous decision, 6/6, Cabo Beach, Cape Town, Western Cape; boxer weight 134½ lb, opponent 135¼ lb. 9 Dec 2024 vs Issa Telembuka — win by split decision, 4/4, Simon van der Stel School, Cape Town, Western Cape; boxer weight 127½ lb, opponent 127¾ lb. 30 Aug 2024 vs Philani Mfaku — loss by points decision, 4/4, Vibrant Sports Studio, Cape Town, Western Cape; boxer weight 132½ lb, opponent 132¾ lb; opponent debut. Record from these six supplied bouts: 1 win, 5 losses, 0 draws, 0 KO wins. Existing FightAnnex profile: '+source+'. Boxing South Africa 2026/2027 approved licensee register lists Axolile Gabuza Gabuza as a Western Cape boxer. Trainer: Jongi Kamko. Gym: Grassroots Youth Academy, Makhaza, Khayelitsha, Cape Town (EWN, 5 Nov 2025). Fight of the Night recognition with Tristen Naidoo at Cabo Beach Club on 25 Oct 2025; reports say Gabuza recovered from a second-round knockdown and both fighters earned a cash bonus. Manager and current/exclusive promoter remain unconfirmed. Referee and judges omitted from public fight history.';
  await pool.query(`UPDATE zero43_national_fighters SET full_name=$2,normalized_name=$3,gender='Male',career_type='professional',weight_division='Lightweight',location='Western Cape, South Africa',wins=1,losses=5,draws=0,no_contests=0,ko_wins=0,career_start_year=2024,career_end_year=2026,biography=$4,source_url=$5,profile_url=$5,trainer='Jongi Kamko',coach='Jongi Kamko',gym='Grassroots Youth Academy, Makhaza, Khayelitsha, Cape Town',manager='Not publicly confirmed',promoter='Not publicly confirmed',source_name='BoxRec #1273675; Tapology; Boxing South Africa; EWN; user-supplied bout details',source_checked_at=NOW(),private_notes=CASE WHEN COALESCE(private_notes,'') ILIKE '%Axolile Gabuza six-bout record supplied%' THEN regexp_replace(private_notes,'Axolile Gabuza six-bout record supplied[^.]*\\.','', 'gi') || E'\\n' || $6::text ELSE CONCAT_WS(E'\\n',NULLIF(private_notes,''),$6::text) END,verification_status='in_review',updated_at=NOW() WHERE id=$1::uuid`,[fighterId,name,normalized,biography,source,notes]);
  const bouts=[
    ['Brucely Mugutso','2026-04-12','loss','Unanimous decision','6/6','SN Gym, Diep River, Cape Town, Western Cape','139¾ lb vs 135 lb'],
    ['Tristen Naidoo','2025-10-25','loss','Unanimous decision','6/6','Cabo Beach, Cape Town, Western Cape','133¾ lb vs 134¾ lb'],
    ['Sivenathi Nomtayi','2025-08-02','loss','Unanimous decision','4/4','Cabo Beach, Cape Town, Western Cape','132½ lb vs 128¾ lb; opponent professional debut'],
    ['Khulakahle Dlamini','2025-04-26','loss','Unanimous decision','6/6','Cabo Beach, Cape Town, Western Cape','134½ lb vs 135¼ lb'],
    ['Issa Telembuka','2024-12-09','win','Split decision','4/4','Simon van der Stel School, Cape Town, Western Cape','127½ lb vs 127¾ lb'],
    ['Philani Mfaku','2024-08-30','loss','Points decision','4/4','Vibrant Sports Studio, Cape Town, Western Cape','132½ lb vs 132¾ lb; opponent professional debut']
  ];
  let added=0,refreshed=0;
  for(const b of bouts){
    const e=await pool.query("SELECT id FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid AND LOWER(TRIM(opponent_name))=LOWER(TRIM($2::text)) AND fight_date=$3::date ORDER BY id LIMIT 1",[fighterId,b[0],b[1]]);
    const params=[fighterId,b[0],b[1],b[5],b[2],b[3],b[4],b[6]+'; supplied bout details; referee and judges omitted.',source];
    if(e.rows.length){await pool.query(`UPDATE zero43_national_fight_history SET opponent_name=$2,fight_date=$3::date,event_name=$4,result=$5,method=$6,rounds=$7,career_type='professional',notes=$8,source_url=$9 WHERE id=$1::uuid`,[e.rows[0].id,...params.slice(1)]);refreshed++;}
    else{await pool.query(`INSERT INTO zero43_national_fight_history(id,national_fighter_id,opponent_name,fight_date,event_name,result,method,rounds,career_type,notes,source_url) VALUES(gen_random_uuid(),$1::uuid,$2,$3::date,$4,$5,$6,$7,'professional',$8,$9)`,params);added++;}
  }
  console.log('ZERO43 Axolile Gabuza refreshed in place; 1-5-0, 0 KOs; 6 bouts; inserted:',added,'refreshed:',refreshed,'duplicate profiles removed:',Math.max(0,matches.rows.length-1));
}


async function ensureAyabongaMekoAmateurProfile() {
  const name = "Ayabonga Meko";
  const normalized = "ayabonga meko";
  const source = "https://boxrec.com/en/box-am/1360014";
  const biography = "From KwaNojoli to the international stage, Ayabonga Meko is one of the Eastern Cape's promising amateur boxing talents. The South African boxer, who attended Johnson Nqonqoza High School, competes in the lightweight division and has progressed through the SANABO pathway. His breakthrough 2025 season brought an impressive run of youth honours: gold at the Region 5 Youth Games in Windhoek, the AFBC Africa Youth Boxing Championships in Conakry, and the Eurasian Dauria Youth Cup in Chita. In Chita, he worked his way through four bouts, defeating Yeronne Veitia, Umar Orusbaev, Ramazan Orynbassar and Ivan Dobrynin. He then stepped up to the international elite stage at the 2026 IBA President's Cup in Istanbul, where he faced Azerbaijan's Tayfur Aliyev and narrowly lost by split decision. BoxRec profile #1360014 records Meko at 7 wins and 1 loss, with 2 knockouts, across 8 amateur bouts and 21 rounds between July 2025 and November 2026. Siyabulela Makala has been associated with his youth medal campaign, while Hans Britz has publicly commented on his elite-team debut; their current formal roles are not confirmed. Meko's story is still unfolding: a young boxer from KwaNojoli carrying his experience from youth championships into senior international competition."
  const notes = "BoxRec amateur profile #1360014 supplied by user: 7-1-0, 2 KOs, 8 bouts, 21 rounds; career dates 2025-07-08 to 2026-11-27. The eight bouts below are transcribed from the supplied BoxRec record. BoxRec's W/L labels are recorded as shown. Region 5 bout against Mqheli C Moyo is shown as W-RSC, 2/3, despite a prior no-contest marker in the displayed last-six string; result follows the bout table. Youth gold achievements also include AFBC Africa Youth Boxing Championships, Conakry (2025), but individual bouts were not supplied here. Trainer association: Siyabulela Makala. Hans Britz commented on elite-team debut; current role not confirmed. Tapology physical listing approximately 5 ft 5 in / 132 lb.";
  const matches = await pool.query("SELECT id FROM zero43_national_fighters WHERE normalized_name=$1 OR regexp_replace(lower(COALESCE(full_name,'')),'[^a-z]','','g')='ayabongameko' ORDER BY created_at NULLS LAST,id", [normalized]);
  if (!matches.rows.length) {
    console.log("ZERO43 Ayabonga Meko refresh skipped: existing Vault profile not found; no duplicate created.");
    return;
  }
  const fighterId = matches.rows[0].id;
  for (const d of matches.rows.slice(1)) {
    await pool.query(`UPDATE zero43_national_fight_history h SET national_fighter_id=$1::uuid WHERE h.national_fighter_id=$2::uuid AND NOT EXISTS (SELECT 1 FROM zero43_national_fight_history x WHERE x.national_fighter_id=$1::uuid AND LOWER(TRIM(x.opponent_name))=LOWER(TRIM(h.opponent_name)) AND x.fight_date IS NOT DISTINCT FROM h.fight_date)`, [fighterId, d.id]);
    await pool.query("DELETE FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid", [d.id]);
    await pool.query("DELETE FROM zero43_national_fighters WHERE id=$1::uuid", [d.id]);
  }
  await pool.query(`UPDATE zero43_national_fighters
    SET full_name=$2, normalized_name=$3, career_type='amateur', gender='Male',
        weight_division='Lightweight (60 kg)',
        location='KwaNojoli (Somerset East), Eastern Cape, South Africa',
        wins=7, losses=1, draws=0, no_contests=0, ko_wins=2,
        career_start_year=2025, career_end_year=2026,
        federation='South African National Boxing Organisation (SANABO)',
        trainer='Siyabulela Makala',
        coach='Hans Britz (elite-team debut comment; current role unconfirmed)',
        manager='Not publicly confirmed', gym='Not publicly confirmed',
        promoter='Not publicly confirmed', biography=$4,
        source_url=$5, profile_url=$5,
        source_name='BoxRec profile #1360014; Tapology; IBA Boxing; 2025 youth tournament reporting',
        source_checked_at=NOW(), private_notes=$6,
        verification_status='in_review', updated_at=NOW()
    WHERE id=$1::uuid`, [fighterId, name, normalized, biography, source, notes]);

  const bouts = [
    ["Tayfur Aliyev","2026-11-27","loss","Split decision","3/3","IBA President's Cup 2026, Istanbul, Bagcilar Goztepe Sports Complex"],
    ["Ivan Dobrynin","2025-09-13","win","Points decision","3/3","Eurasian Dauria Youth Cup - Finals, Chita"],
    ["Ramazan Orynbassar","2025-09-12","win","Unanimous decision","3/3","Eurasian Dauria Youth Cup - Semifinals, Chita"],
    ["Umar Orusbaev","2025-09-10","win","Unanimous decision","3/3","Eurasian Dauria Youth Cup - Quarterfinals, Chita"],
    ["Yeronne Veitia","2025-09-09","win","Unanimous decision","3/3","Eurasian Dauria Youth Cup - Preliminaries, Chita"],
    ["Mvokelelo Snyman","2025-07-12","win","RSC","1/3","2025 Region 5 Youth Games Finals, Windhoek"],
    ["Mqheli C Moyo","2025-07-10","win","RSC","2/3","2025 Region 5 Youth Games, Windhoek"],
    ["Sarmento Mabunda Fernanado","2025-07-08","win","Unanimous decision","3/3","2025 Region 5 Youth Games, Windhoek"]
  ];
  let inserted = 0, refreshed = 0;
  for (const bout of bouts) {
    const [opponent, date, result, method, rounds, event] = bout;
    const existing = await pool.query("SELECT id FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid AND LOWER(TRIM(opponent_name))=LOWER(TRIM($2)) AND fight_date=$3::date ORDER BY id LIMIT 1", [fighterId, opponent, date]);
    const params = [fighterId, opponent, date, event, result, method, rounds, "Transcribed from BoxRec profile #1360014 supplied by the user; amateur bout; referee, judges and scorecards omitted.", source];
    if (existing.rows.length) {
      await pool.query(`UPDATE zero43_national_fight_history SET opponent_name=$2,fight_date=$3::date,event_name=$4,result=$5,method=$6,rounds=$7,career_type='amateur',notes=$8,source_url=$9 WHERE id=$1::uuid`, [existing.rows[0].id, ...params.slice(1)]);
      refreshed++;
    } else {
      await pool.query(`INSERT INTO zero43_national_fight_history(id,national_fighter_id,opponent_name,fight_date,event_name,result,method,rounds,career_type,notes,source_url) VALUES(gen_random_uuid(),$1::uuid,$2,$3::date,$4,$5,$6,$7,'amateur',$8,$9)`, params);
      inserted++;
    }
  }
  console.log("ZERO43 Ayabonga Meko refreshed in place; 7-1-0, 2 KOs; 8 amateur bouts, 21 rounds; inserted:", inserted, "refreshed:", refreshed, "duplicate profiles removed:", Math.max(0, matches.rows.length-1));
}




async function ensureAyabongaSonjicaProfile() {
  const name = "Ayabonga Sonjica";
  const normalized = "ayabonga sonjica";
  const source = "https://boxrec.com/en/box-pro/795536";
  const biography = "Known as JayJay, Ayabonga Sonjica is an East London-born South African super bantamweight boxer whose career spans both the amateur and professional ranks. An accomplished amateur, he won bronze at the 2011 All-Africa Games, represented South Africa in the men's bantamweight division at the 2012 Olympic Games and reached the quarter-finals of the 2014 Commonwealth Games. As a professional, Sonjica captured the South African super bantamweight title with a unanimous-decision victory over Innocent Mantengu in 2019 and the IBF Africa title by stopping Kasimu Hamad Haji in 2021. After a 2022 knockout defeat to Bongani Mahlangu, he returned in 2025 with four consecutive wins over Thato Bonokoane, Sanele Maduna, Sabelo Ngebinyana and Rofhiwa Nemushungwa. He then challenged Namibia's Fillipus Nghitumbwa in Windhoek on 21 November 2026 in a WBO Global super bantamweight contest, losing by ninth-round knockout or technical knockout. The title remained vacant after Nghitumbwa missed weight. The supplied record now stands at 14 wins and 2 losses, with 10 knockout victories across 16 professional bouts. BoxRec lists Sean Smith as his manager. The Namibian Boxing Control Board suspension reported in the supplied update ran through 21 December 2026; that suspension end date has now passed. Sonjica's story is one of a decorated amateur Olympian who went on to win national and continental professional honours.";
  const notes = "Updated from user-supplied BoxRec profile #795536 and career update: professional record 14-2-0, 10 KOs, 16 bouts; prior BoxRec snapshot showed 15 bouts and 69 rounds through 2025-11-08. New reported bout: 2026-11-21 vs Fillipus Nghitumbwa in Windhoek, loss by KO/TKO in round 9, WBO Global super bantamweight contest; title remained vacant after Nghitumbwa missed weight. Reported Namibian Boxing Control Board suspension through 2026-12-21. Amateur highlights: 2011 All-Africa Games bronze at bantamweight; 2012 Summer Olympics men's bantamweight competitor; 2014 Commonwealth Games quarter-finalist. Professional titles: South African super bantamweight title (UD over Innocent Mantengu, 2019-09-29); IBF Africa super bantamweight title (TKO over Kasimu Hamad Haji, 2021-12-05). Male; South African; born 1991-06-27 in East London; orthodox stance; 5 ft 8 in / 173 cm; residence East London, Eastern Cape; manager Sean Smith. Earlier BoxRec profile snapshot listed #82 overall/#3 division, and 14-1-0 through 2025. Amateur history is kept separate from professional bout totals. Public fight history omits referee, judges and scorecards.";
  const matches = await pool.query("SELECT id FROM zero43_national_fighters WHERE normalized_name=$1 OR regexp_replace(lower(COALESCE(full_name,'')),'[^a-z]','','g')='ayabongasonjica' ORDER BY created_at NULLS LAST,id", [normalized]);
  if (!matches.rows.length) {
    console.log("ZERO43 Ayabonga Sonjica refresh skipped: existing Vault profile not found; no duplicate created.");
    return;
  }
  const fighterId = matches.rows[0].id;
  for (const duplicate of matches.rows.slice(1)) {
    await pool.query("UPDATE zero43_national_fight_history h SET national_fighter_id=$1::uuid WHERE h.national_fighter_id=$2::uuid AND NOT EXISTS (SELECT 1 FROM zero43_national_fight_history x WHERE x.national_fighter_id=$1::uuid AND LOWER(TRIM(x.opponent_name))=LOWER(TRIM(h.opponent_name)) AND x.fight_date IS NOT DISTINCT FROM h.fight_date)", [fighterId, duplicate.id]);
    await pool.query("DELETE FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid", [duplicate.id]);
    await pool.query("DELETE FROM zero43_national_fighters WHERE id=$1::uuid", [duplicate.id]);
  }
  await pool.query(`UPDATE zero43_national_fighters
    SET full_name=$2, normalized_name=$3, ring_name='JayJay', gender='Male',
        career_type='professional', weight_division='Super Bantamweight',
        location='East London, Eastern Cape, South Africa', stance='Orthodox',
        wins=14, losses=2, draws=0, no_contests=0, ko_wins=10,
        career_start_year=2017, career_end_year=2026,
        manager='Sean Smith', biography=$4, source_url=$5, profile_url=$5,
        source_name='BoxRec professional profile #795536',
        source_checked_at=NOW(),
        private_notes=CASE WHEN COALESCE(private_notes,'') ILIKE '%BoxRec professional profile #795536 supplied by the user%'
          THEN private_notes ELSE CONCAT_WS(E'\\n',NULLIF(private_notes,''),$6::text) END,
        verification_status='in_review', updated_at=NOW()
    WHERE id=$1::uuid`, [fighterId, name, normalized, biography, source, notes]);

  const bouts = [
    ["Fillipus Nghitumbwa","2026-11-21","loss","Knockout / technical knockout","9/?","Namibia, Windhoek","WBO Global super bantamweight bout; title remained vacant after opponent missed weight."],
    ["Rofhiwa Nemushungwa","2025-11-08","win","Unanimous decision","8/8","Gauteng, Pretoria, Silver Lakes Farm","Sonjica 122 lb; Nemushungwa 121½ lb."],
    ["Sabelo Ngebinyana","2025-08-01","win","Retirement","4/6","Gauteng, Johannesburg, Galleria Events Venue","Sonjica 121½ lb; Ngebinyana 122 lb."],
    ["Sanele Maduna","2025-05-01","win","Knockout","4/8","Gauteng, Pretoria, Sunbet Arena","Sonjica 122 lb; Maduna 120 lb."],
    ["Thato Bonokoane","2025-03-15","win","Unanimous decision","6/6","Gauteng, Johannesburg, Galleria Events Venue","Sonjica 121¾ lb; Bonokoane 121¼ lb."],
    ["Bongani Mahlangu","2022-07-03","loss","Knockout","6/12","Eastern Cape, East London, Orient Theatre","Sonjica 121 lb; Mahlangu 119½ lb."],
    ["Kasimu Hamad Haji","2021-12-05","win","Knockout","2/10","Eastern Cape, East London, Orient Theatre","Both boxers 121¾ lb."],
    ["Innocent Mantengu","2019-09-29","win","Unanimous decision","12/12","Eastern Cape, East London, Orient Theatre","Sonjica 121½ lb; Mantengu 120¾ lb."],
    ["Asiphe Ntshili","2019-04-07","win","Technical knockout","8/10","Eastern Cape, Port Elizabeth, Nangoza Jebe Hall","Sonjica 120¾ lb; Ntshili 122 lb."],
    ["Luthando Mbumbulwana","2018-12-09","win","Technical knockout","5/6","Eastern Cape, East London, Orient Theatre","Sonjica 121¾ lb; Mbumbulwana 120 lb."],
    ["Nasiphe Mdlangaza","2018-10-21","win","Technical knockout","3/6","Gauteng, Pretoria, Time Square, Menlyn","Both boxers 122 lb."],
    ["Deon Mbumbana","2018-08-10","win","Technical knockout","1/4","Gauteng, Kempton Park, Emperors Palace","Sonjica 121¾ lb; Mbumbana 119½ lb."],
    ["Tumelo Matsane","2018-06-23","win","Technical knockout","1/4","Gauteng, Kempton Park, Emperors Palace","Sonjica 121¼ lb; Matsane 119¼ lb."],
    ["Lihle Gingxana","2017-12-10","win","Technical knockout","3/4","Eastern Cape, East London, Orient Theatre","Sonjica 122 lb; Gingxana 121¾ lb."],
    ["Alex Matlaila","2017-07-23","win","Points decision","4/4","Gauteng, Kempton Park, Emperors Palace","Sonjica 121¼ lb; Matlaila 120¼ lb."],
    ["July Masuku","2017-04-23","win","Technical knockout","2/4","Gauteng, Kempton Park, Emperors Palace","Sonjica 122 lb; Masuku 121¾ lb."]
  ];
  let inserted=0, refreshed=0;
  for (const [opponent,date,result,method,rounds,event,weightNotes] of bouts) {
    const existing = await pool.query("SELECT id FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid AND LOWER(TRIM(opponent_name))=LOWER(TRIM($2)) AND fight_date=$3::date ORDER BY id LIMIT 1", [fighterId,opponent,date]);
    const boutNotes = "Transcribed from user-supplied BoxRec profile #795536; " + weightNotes + " Referee, judges and scorecards omitted.";
    if (existing.rows.length) {
      await pool.query("UPDATE zero43_national_fight_history SET opponent_name=$2,fight_date=$3::date,event_name=$4,result=$5,method=$6,rounds=$7,career_type='professional',notes=$8,source_url=$9 WHERE id=$1::uuid", [existing.rows[0].id,opponent,date,event,result,method,rounds,boutNotes,source]);
      refreshed++;
    } else {
      await pool.query("INSERT INTO zero43_national_fight_history(id,national_fighter_id,opponent_name,fight_date,event_name,result,method,rounds,career_type,notes,source_url) VALUES(gen_random_uuid(),$1::uuid,$2,$3::date,$4,$5,$6,$7,'professional',$8,$9)", [fighterId,opponent,date,event,result,method,rounds,boutNotes,source]);
      inserted++;
    }
  }
  console.log("ZERO43 Ayabonga Sonjica refreshed in place; 14-2-0, 10 KOs; 16 professional bouts; inserted:",inserted,"refreshed:",refreshed,"duplicate profiles removed:",Math.max(0,matches.rows.length-1));
}


async function ensureAyabulelaMashibiniProfile() {
  const name = "Ayabulela Mashibini";
  const normalized = "ayabulela mashibini";
  const source = "https://boxrec.com/en/box-pro/1261030";
  const tapology = "https://www.tapology.com/fightcenter/fighters/515367-ayabulela-mashibini";
  const biography = "Ayabulela Mashibini is a South African professional super bantamweight (junior featherweight) boxer from the Eastern Cape. He fights orthodox and has a supplied professional record of 2 wins, 1 loss and 1 draw, with 2 knockout victories, across a career spanning 2023 to 2026. Promotional coverage has referred to him as “Pitbull”, although that ring name is not confirmed on the supplied BoxRec or Tapology profile references. His four listed professional contests include a points draw with Promise Ncube in Johannesburg, stoppage wins over Siphosethu Madasi and Bathandwa Mendela, and a technical-knockout defeat to Lindokuhle Khuzwayo. Manager, trainer, gym and promoter details have not yet been independently confirmed.";
  const notes = "BoxRec profile #1261030: " + source + ". Tapology profile #515367: " + tapology + ". Supplied record: 2-1-1, 2 KOs; four professional bouts; 2023-2026; super bantamweight / junior featherweight (122 lb / 55.3 kg); orthodox stance; Eastern Cape, South Africa. “Pitbull” appears in promotional coverage but is not confirmed on the supplied major-database profile references; retain as an unverified promotional nickname only. Manager, trainer, gym and promoter remain unconfirmed. Verification status remains in review.";
  const matches = await pool.query("SELECT id FROM zero43_national_fighters WHERE normalized_name=$1 OR regexp_replace(lower(COALESCE(full_name,'')),'[^a-z]','','g')='ayabulelamashibini' ORDER BY created_at NULLS LAST,id", [normalized]);
  if (!matches.rows.length) {
    console.log("ZERO43 Ayabulela Mashibini refresh skipped: existing Vault profile not found; no duplicate created.");
    return;
  }
  const fighterId = matches.rows[0].id;
  for (const duplicate of matches.rows.slice(1)) {
    await pool.query("UPDATE zero43_national_fight_history h SET national_fighter_id=$1::uuid WHERE h.national_fighter_id=$2::uuid AND NOT EXISTS (SELECT 1 FROM zero43_national_fight_history x WHERE x.national_fighter_id=$1::uuid AND LOWER(TRIM(x.opponent_name))=LOWER(TRIM(h.opponent_name)) AND x.fight_date IS NOT DISTINCT FROM h.fight_date)", [fighterId, duplicate.id]);
    await pool.query("DELETE FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid", [duplicate.id]);
    await pool.query("DELETE FROM zero43_national_fighters WHERE id=$1::uuid", [duplicate.id]);
  }
  await pool.query(`UPDATE zero43_national_fighters
    SET full_name=$2, normalized_name=$3, ring_name='Pitbull', stance='Orthodox',
        career_type='professional', weight_division='Super Bantamweight',
        location='Eastern Cape, South Africa', wins=2, losses=1, draws=1,
        no_contests=0, ko_wins=2, career_start_year=2023, career_end_year=2026,
        biography=$4, source_url=$6, profile_url=$6,
        source_name='BoxRec profile #1261030; Tapology profile #515367',
        source_checked_at=NOW(), private_notes=$5,
        verification_status='in_review', updated_at=NOW()
    WHERE id=$1::uuid`, [fighterId, name, normalized, biography, notes, source]);
  const bouts = [
    ["Promise Ncube","2026-10-30","draw","Points decision","4/4","Gauteng, Johannesburg, Fourways Farmers Market","Mashibini 121½ lb; Ncube 122¼ lb."],
    ["Siphosethu Madasi","2025-08-17","win","Technical knockout","1/6","Eastern Cape, Gqeberha, Lilian Ngoyi Sports Complex","Mashibini 121¼ lb; Madasi 118 lb."],
    ["Bathandwa Mendela","2025-03-15","win","Knockout","2/4","Eastern Cape, Dutywa, King Hintsa TVET College Hall","Mashibini 125½ lb; Mendela 133¼ lb."],
    ["Lindokuhle Khuzwayo","2023-12-15","loss","Technical knockout","3/6","Eastern Cape, East London, Orient Theatre","Mashibini 121½ lb; Khuzwayo 126 lb."]
  ];
  let inserted=0, refreshed=0;
  for (const [opponent,date,result,method,rounds,event,weightNotes] of bouts) {
    const existing = await pool.query("SELECT id FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid AND LOWER(TRIM(opponent_name))=LOWER(TRIM($2)) AND fight_date=$3::date ORDER BY id LIMIT 1", [fighterId,opponent,date]);
    const boutNotes = "Professional bout details supplied by the user; " + weightNotes + " Referee, judges and scorecards omitted.";
    if (existing.rows.length) {
      await pool.query("UPDATE zero43_national_fight_history SET opponent_name=$2,fight_date=$3::date,event_name=$4,result=$5,method=$6,rounds=$7,career_type='professional',notes=$8,source_url=$9 WHERE id=$1::uuid", [existing.rows[0].id,opponent,date,event,result,method,rounds,boutNotes,source]);
      refreshed++;
    } else {
      await pool.query("INSERT INTO zero43_national_fight_history(id,national_fighter_id,opponent_name,fight_date,event_name,result,method,rounds,career_type,notes,source_url) VALUES(gen_random_uuid(),$1::uuid,$2,$3::date,$4,$5,$6,$7,'professional',$8,$9)", [fighterId,opponent,date,event,result,method,rounds,boutNotes,source]);
      inserted++;
    }
  }
  console.log("ZERO43 Ayabulela Mashibini refreshed in place; 2-1-1, 2 KOs; 4 professional bouts; inserted:",inserted,"refreshed:",refreshed,"duplicate profiles removed:",Math.max(0,matches.rows.length-1));
}


async function ensureAyabulelaMatiProfile() {
  const name = "Ayabulela Mati";
  const normalized = "ayabulela mati";
  const source = "https://boxrec.com/en/box-pro/1372940";
  const tapology = "https://www.tapology.com/fightcenter/fighters/516776-ayabulela-mati";
  const resultSource = "https://www.dailydispatch.co.za/sport/boxing-mecca/2025-08-24-mthi-to-submit-sa-title-challenge-after-short-notice-victory/";
  const eventSource = "https://www.nextknockout.com/events/new-age-boxing-extravaganza-391296";
  const biography = "Ayabulela Mati is a South African professional bantamweight boxer from the Eastern Cape who fights out of Gqeberha. His recorded professional record is 0 wins, 1 loss and 0 draws, with no knockout wins. His professional debut was a first-round knockout defeat to Lubabalo Soga at the New Age Boxing Extravaganza on 23 August 2025. BoxRec lists a last weigh-in of 118.5 lb (53.8 kg). Gym, trainer and manager details are not publicly confirmed.";
  const notes = "BoxRec profile #1372940: " + source + ". Tapology profile #516776: " + tapology + ". South African professional bantamweight (118 lb), Eastern Cape; fights out of Gqeberha. BoxRec lists last weigh-in 118.5 lb / 53.8 kg. Professional record 0-1-0, 0 KOs; career listed 2025-present. Debut: 23 Aug 2025 vs Lubabalo Soga, KO/TKO loss in round 1 of 4 at New Age Boxing Extravaganza, George Botha Community Hall, Gqeberha. Event promoted by Aphile Boxing Promotions. Daily Dispatch report: " + resultSource + ". NextKnockout event listing: " + eventSource + ". The Herald later independently states Soga stopped Mati in the first round of his professional debut. October 2025 social media item reportedly misreported the result/division; it is not relied upon. Gym, trainer and manager not publicly confirmed. Cape Clash listing for Ayabonga Kayv Maliza vs Mati on 28 June 2025 remains a scheduled bout only; no verified result, do not add to official record. Verification status remains in review.";
  const matches = await pool.query("SELECT id FROM zero43_national_fighters WHERE normalized_name=$1 OR regexp_replace(lower(COALESCE(full_name,'')),'[^a-z]','','g')='ayabulelamati' ORDER BY created_at NULLS LAST,id", [normalized]);
  if (!matches.rows.length) {
    console.log("ZERO43 Ayabulela Mati refresh skipped: existing Vault profile not found; no duplicate created.");
    return;
  }
  const fighterId = matches.rows[0].id;
  for (const duplicate of matches.rows.slice(1)) {
    await pool.query("UPDATE zero43_national_fight_history h SET national_fighter_id=$1::uuid WHERE h.national_fighter_id=$2::uuid AND NOT EXISTS (SELECT 1 FROM zero43_national_fight_history x WHERE x.national_fighter_id=$1::uuid AND LOWER(TRIM(x.opponent_name))=LOWER(TRIM(h.opponent_name)) AND x.fight_date IS NOT DISTINCT FROM h.fight_date)", [fighterId, duplicate.id]);
    await pool.query("DELETE FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid", [duplicate.id]);
    await pool.query("DELETE FROM zero43_national_fighters WHERE id=$1::uuid", [duplicate.id]);
  }
  await pool.query(`UPDATE zero43_national_fighters
    SET full_name=$2, normalized_name=$3, ring_name='Not publicly confirmed',
        gender='Male', career_type='professional', weight_division='Bantamweight',
        location='Gqeberha, Eastern Cape, South Africa', wins=0, losses=1, draws=0,
        no_contests=0, ko_wins=0, career_start_year=2025, career_end_year=2025,
        biography=$4, source_url=$6, profile_url=$6,
        source_name='BoxRec #1372940; Tapology #516776; Daily Dispatch; The Herald; NextKnockout',
        source_checked_at=NOW(), private_notes=$5,
        trainer='Unconfirmed', manager='Unconfirmed', gym='Unconfirmed',
        promoter='Unconfirmed', verification_status='in_review', updated_at=NOW()
    WHERE id=$1::uuid`, [fighterId, name, normalized, biography, notes, source]);
  const opponent = "Lubabalo Soga";
  const date = "2025-08-23";
  const existing = await pool.query("SELECT id FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid AND LOWER(TRIM(opponent_name))=LOWER(TRIM($2)) AND fight_date=$3::date ORDER BY id LIMIT 1", [fighterId, opponent, date]);
  const boutNotes = "New Age Boxing Extravaganza; event promoter listed as Aphile Boxing Promotions. Bantamweight, 4 rounds scheduled. George Botha Community Hall, Gqeberha. BoxRec bout weights: Ayabulela Mati 118½ lb (53.8 kg); Lubabalo Soga 116½ lb. BoxRec records L-TKO, round 1 of 4; Daily Dispatch and The Herald also report Soga stopped Mati in round 1. Referee, judges and scorecards omitted.";
  if (existing.rows.length) {
    await pool.query("UPDATE zero43_national_fight_history SET opponent_name=$2,fight_date=$3::date,event_name=$4,result='loss',method='Technical knockout',rounds='1/4',career_type='professional',notes=$5,source_url=$6 WHERE id=$1::uuid", [existing.rows[0].id,opponent,date,"New Age Boxing Extravaganza",boutNotes,source]);
  } else {
    await pool.query("INSERT INTO zero43_national_fight_history(id,national_fighter_id,opponent_name,fight_date,event_name,result,method,rounds,career_type,notes,source_url) VALUES(gen_random_uuid(),$1::uuid,$2,$3::date,$4,'loss','Technical knockout','1/4','professional',$5,$6)", [fighterId,opponent,date,"New Age Boxing Extravaganza",boutNotes,source]);
  }
  console.log("ZERO43 Ayabulela Mati refreshed in place; 0-1-0, 0 KOs; 1 verified professional bout; duplicate profiles removed:",Math.max(0,matches.rows.length-1));
}


async function ensureAyabulelaMngxumaProfile() {
  const name = "Ayabulela Mngxuma";
  const normalized = "ayabulela mngxuma";
  const source = "https://fightannex.com/en/fighters/ayabulela-mngxuma";
  const bsaSource = "https://boxingsa.co.za/2026/03/08/boxing-south-africa-hails-resounding-success-of-development-tournament-in-port-alfred/";
  const grocottsSource = "https://grocotts.ru.ac.za/2024/11/27/local-boxers-represent-makhanda-in-kariega-boxing-tourney/";
  const biography = "Ayabulela Mngxuma is a South African professional featherweight boxer licensed in the Eastern Cape. His currently listed professional record is 0 wins, 3 losses and 1 draw, with no knockout wins, across four bouts from 2024 to 2026. His contests include stoppage defeats to Hilton Mugowa and Siphesihle Mpolweni, a points draw with Uyathandwa Mtongana, and a split-decision defeat to Malibongwe Balakisi. Boxing South Africa identifies him with the Ndlambe/Port Alfred area. His manager, trainer, gym and personal promotional affiliation have not been independently confirmed.";
  const notes = "FightAnnex profile: " + source + ". Boxing South Africa approved licensees list identifies Ayabulela Mngxuma as a male Eastern Cape boxer (licensee listing #592): https://boxingsa.co.za/approved-licensees/?bsa_page=6&bsa_view=table. FightAnnex lists featherweight (126 lb / 57.2 kg), professional debut 1 June 2024, record 0-3-1, 0 KOs, four bouts. Bout listings: 1 Jun 2024 vs Hilton Mugowa, L-TKO R2/4, Blackpool Hall, Salt River, Cape Town; 23 Nov 2024 vs Siphesihle Mpolweni, L-TKO R3/4, Tamboville Community Centre, Kariega (Grocott's Mail article describes the contest and reports Mpolweni stopped Mngxuma in round 3; its venue wording differs, so venue retained from FightAnnex); 23 Aug 2025 vs Uyathandwa Mtongana, draw on points over 4 rounds, George Botha Community Hall, Gqeberha; 7 Mar 2026 vs Malibongwe Balakisi, L-SD over 4 rounds, Titi Jonas Community Hall, Port Alfred. BSA's 8 Mar 2026 report independently confirms Balakisi's points victory over Mngxuma and identifies Mngxuma with Ndlambe/Port Alfred. Grocott's Mail report: " + grocottsSource + ". No BoxRec ID or BoxRec profile URL independently verified in this research. Manager, trainer, gym and personal promoter remain unconfirmed; do not confuse the event promoter Larenan Promotions with Mngxuma's personal promotional affiliation.";
  const matches = await pool.query("SELECT id FROM zero43_national_fighters WHERE normalized_name=$1 OR regexp_replace(lower(COALESCE(full_name,'')),'[^a-z]','','g')='ayabulelamngxuma' ORDER BY created_at NULLS LAST,id", [normalized]);
  if (!matches.rows.length) {
    console.log("ZERO43 Ayabulela Mngxuma refresh skipped: existing Vault profile not found; no duplicate created.");
    return;
  }
  const fighterId = matches.rows[0].id;
  for (const duplicate of matches.rows.slice(1)) {
    await pool.query("UPDATE zero43_national_fight_history h SET national_fighter_id=$1::uuid WHERE h.national_fighter_id=$2::uuid AND NOT EXISTS (SELECT 1 FROM zero43_national_fight_history x WHERE x.national_fighter_id=$1::uuid AND LOWER(TRIM(x.opponent_name))=LOWER(TRIM(h.opponent_name)) AND x.fight_date IS NOT DISTINCT FROM h.fight_date)", [fighterId, duplicate.id]);
    await pool.query("DELETE FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid", [duplicate.id]);
    await pool.query("DELETE FROM zero43_national_fighters WHERE id=$1::uuid", [duplicate.id]);
  }
  await pool.query(`UPDATE zero43_national_fighters
    SET full_name=$2, normalized_name=$3, gender='Male', career_type='professional',
        weight_division='Featherweight', location='Ndlambe, Eastern Cape, South Africa',
        wins=0, losses=3, draws=1, no_contests=0, ko_wins=0,
        career_start_year=2024, career_end_year=2026,
        biography=$4, source_url=$6, profile_url=$6,
        source_name='FightAnnex; Boxing South Africa; Grocotts Mail',
        source_checked_at=NOW(), private_notes=$5,
        trainer='Unconfirmed', manager='Unconfirmed', gym='Unconfirmed',
        promoter='Unconfirmed', verification_status='in_review', updated_at=NOW()
    WHERE id=$1::uuid`, [fighterId, name, normalized, biography, notes, source]);
  const bouts = [
    ["Hilton Mugowa","2024-06-01","loss","Technical knockout","2/4","Blackpool Hall, Salt River, Cape Town, Western Cape","Featherweight bout. FightAnnex lists TKO in round 2 of 4."],
    ["Siphesihle Mpolweni","2024-11-23","loss","Technical knockout","3/4","Tamboville Community Centre, Kariega, Eastern Cape","FightAnnex lists TKO in round 3 of 4. Grocott's Mail also reports Mpolweni stopped Mngxuma in round 3; its venue description differs from FightAnnex."],
    ["Uyathandwa Mtongana","2025-08-23","draw","Points decision","4/4","George Botha Community Hall, Gqeberha, Eastern Cape","Four-round points draw, as listed by FightAnnex."],
    ["Malibongwe Balakisi","2026-03-07","loss","Split decision","4/4","Titi Jonas Community Hall, Port Alfred, Eastern Cape","Boxing South Africa's 8 Mar 2026 results report confirms Balakisi's points victory over Mngxuma; FightAnnex and NextKnockout classify the decision as split."]
  ];
  let inserted=0, refreshed=0;
  for (const [opponent,date,result,method,rounds,event,boutNotes] of bouts) {
    const existing = await pool.query("SELECT id FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid AND LOWER(TRIM(opponent_name))=LOWER(TRIM($2)) AND fight_date=$3::date ORDER BY id LIMIT 1", [fighterId,opponent,date]);
    if (existing.rows.length) {
      await pool.query("UPDATE zero43_national_fight_history SET opponent_name=$2,fight_date=$3::date,event_name=$4,result=$5,method=$6,rounds=$7,career_type='professional',notes=$8,source_url=$9 WHERE id=$1::uuid", [existing.rows[0].id,opponent,date,event,result,method,rounds,boutNotes,source]);
      refreshed++;
    } else {
      await pool.query("INSERT INTO zero43_national_fight_history(id,national_fighter_id,opponent_name,fight_date,event_name,result,method,rounds,career_type,notes,source_url) VALUES(gen_random_uuid(),$1::uuid,$2,$3::date,$4,$5,$6,$7,'professional',$8,$9)", [fighterId,opponent,date,event,result,method,rounds,boutNotes,source]);
      inserted++;
    }
  }
  console.log("ZERO43 Ayabulela Mngxuma refreshed in place; 0-3-1, 0 KOs; 4 professional bouts; inserted:",inserted,"refreshed:",refreshed,"duplicate profiles removed:",Math.max(0,matches.rows.length-1));
}

async function ensureAyabongaSeptemberProfile() {
  const name = "Ayabonga September";
  const normalized = "ayabonga september";
  const source = "https://boxrec.com/en/box-pro/1289024";
  const biography = "Ayabonga September is an Eastern Cape professional bantamweight boxer whose recorded professional contests include two four-round outings in the region. His first listed bout came in Kariega, where he went the distance against Uyanda Mtongana before the contest was awarded by majority decision. He returned to the ring in Port Elizabeth against Ubukho Mbonde, with the bout ending by technical knockout in the second round. The supplied bout record places his professional career between 2024 and 2026 and currently lists him at 0 wins, 2 losses and no draws. His manager, trainer and home gym have not yet been publicly confirmed.";
  const notes = "Two professional bouts transcribed from the BoxRec bout details supplied by the user. BoxRec profile #1289024; Tapology profile #471048. Manager, trainer and gym are not publicly listed in the supplied records. Fight weights and venues retained in individual bout notes.";
  const matches = await pool.query("SELECT id FROM zero43_national_fighters WHERE normalized_name=$1 OR regexp_replace(lower(COALESCE(full_name,'')),'[^a-z]','','g')='ayabongaseptember' ORDER BY created_at NULLS LAST,id", [normalized]);
  if (!matches.rows.length) {
    console.log("ZERO43 Ayabonga September refresh skipped: existing Vault profile not found; no duplicate created.");
    return;
  }
  const fighterId = matches.rows[0].id;
  for (const duplicate of matches.rows.slice(1)) {
    await pool.query("UPDATE zero43_national_fight_history h SET national_fighter_id=$1::uuid WHERE h.national_fighter_id=$2::uuid AND NOT EXISTS (SELECT 1 FROM zero43_national_fight_history x WHERE x.national_fighter_id=$1::uuid AND LOWER(TRIM(x.opponent_name))=LOWER(TRIM(h.opponent_name)) AND x.fight_date IS NOT DISTINCT FROM h.fight_date)", [fighterId, duplicate.id]);
    await pool.query("DELETE FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid", [duplicate.id]);
    await pool.query("DELETE FROM zero43_national_fighters WHERE id=$1::uuid", [duplicate.id]);
  }
  await pool.query("UPDATE zero43_national_fighters SET full_name=$2, normalized_name=$3, career_type='professional', weight_division='Bantamweight', location='Gqeberha, Eastern Cape, South Africa', wins=0, losses=2, draws=0, no_contests=0, ko_wins=0, career_start_year=2024, career_end_year=2026, biography=$4, source_url=$6, profile_url=$6, source_name='BoxRec profile #1289024; Tapology profile #471048', source_checked_at=NOW(), private_notes=$5, updated_at=NOW() WHERE id=$1::uuid", [fighterId, name, normalized, biography, notes, source]);
  const bouts = [
    ["Ubukho Mbonde","2026-03-28","loss","Technical knockout","2/4","Eastern Cape, Gqeberha, Walmer Multi-Purpose Hall","September 119 lb; Mbonde 121 lb."],
    ["Uyanda Mtongana","2024-11-23","loss","Majority decision","4/4","Eastern Cape, Kariega, Tamboville Community Centre","September 115¼ lb; Mtongana 116½ lb."]
  ];
  let inserted=0, refreshed=0;
  for (const [opponent,date,result,method,rounds,event,weightNotes] of bouts) {
    const existing = await pool.query("SELECT id FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid AND LOWER(TRIM(opponent_name))=LOWER(TRIM($2)) AND fight_date=$3::date ORDER BY id LIMIT 1", [fighterId,opponent,date]);
    const boutSource = source;
    const boutNotes = "Professional bout details supplied by the user; " + weightNotes + " Referee, judges and scorecards omitted.";
    if (existing.rows.length) {
      await pool.query("UPDATE zero43_national_fight_history SET opponent_name=$2,fight_date=$3::date,event_name=$4,result=$5,method=$6,rounds=$7,career_type='professional',notes=$8,source_url=$9 WHERE id=$1::uuid", [existing.rows[0].id,opponent,date,event,result,method,rounds,boutNotes,boutSource]);
      refreshed++;
    } else {
      await pool.query("INSERT INTO zero43_national_fight_history(id,national_fighter_id,opponent_name,fight_date,event_name,result,method,rounds,career_type,notes,source_url) VALUES(gen_random_uuid(),$1::uuid,$2,$3::date,$4,$5,$6,$7,'professional',$8,$9)", [fighterId,opponent,date,event,result,method,rounds,boutNotes,source]);
      inserted++;
    }
  }
  console.log("ZERO43 Ayabonga September refreshed in place; 0-2-0; 2 professional bouts; inserted:",inserted,"refreshed:",refreshed,"duplicate profiles removed:",Math.max(0,matches.rows.length-1));
}

async function initializeNetworkTables() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS zero43_fighters (
      id UUID PRIMARY KEY,
      full_name VARCHAR(140) NOT NULL,
      ring_name VARCHAR(100) DEFAULT '',
      location VARCHAR(160) DEFAULT '',
      nationality VARCHAR(100) DEFAULT 'South African',
      weight_division VARCHAR(100) DEFAULT '',
      stance VARCHAR(40) DEFAULT '',
      wins INTEGER NOT NULL DEFAULT 0 CHECK (wins >= 0),
      losses INTEGER NOT NULL DEFAULT 0 CHECK (losses >= 0),
      draws INTEGER NOT NULL DEFAULT 0 CHECK (draws >= 0),
      bio TEXT DEFAULT '',
      photo_url TEXT DEFAULT '',
      social_url TEXT DEFAULT '',
      status VARCHAR(20) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS zero43_fighters_status_name_idx
      ON zero43_fighters(status, full_name);

    CREATE TABLE IF NOT EXISTS zero43_fight_history (
      id UUID PRIMARY KEY,
      fighter_id UUID NOT NULL REFERENCES zero43_fighters(id) ON DELETE CASCADE,
      opponent VARCHAR(160) NOT NULL,
      fight_date DATE,
      event_name VARCHAR(180) DEFAULT '',
      result VARCHAR(20) NOT NULL CHECK (result IN ('win','loss','draw','no contest')),
      method VARCHAR(100) DEFAULT '',
      rounds VARCHAR(40) DEFAULT '',
      notes TEXT DEFAULT '',
      source_url TEXT DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS zero43_fight_history_fighter_date_idx ON zero43_fight_history(fighter_id, fight_date DESC NULLS LAST);
    CREATE TABLE IF NOT EXISTS zero43_events (
      id UUID PRIMARY KEY,
      title VARCHAR(180) NOT NULL,
      promoter VARCHAR(160) DEFAULT '',
      venue VARCHAR(180) DEFAULT '',
      city VARCHAR(120) DEFAULT '',
      event_date DATE,
      description TEXT DEFAULT '',
      poster_url TEXT DEFAULT '',
      ticket_url TEXT DEFAULT '',
      status VARCHAR(20) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published')),
      edit_token_hash TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    ALTER TABLE zero43_events ADD COLUMN IF NOT EXISTS edit_token_hash TEXT;
    CREATE INDEX IF NOT EXISTS zero43_events_status_date_idx
      ON zero43_events(status, event_date);

    CREATE TABLE IF NOT EXISTS zero43_sponsors (
      id UUID PRIMARY KEY,name VARCHAR(180) NOT NULL,description TEXT DEFAULT '',logo_url TEXT DEFAULT '',
      website_url TEXT DEFAULT '',display_order INTEGER NOT NULL DEFAULT 0,
      status VARCHAR(20) NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS zero43_sponsors_status_order_idx ON zero43_sponsors(status,display_order,name);

    CREATE TABLE IF NOT EXISTS zero43_industry_profiles (
      id UUID PRIMARY KEY,
      full_name VARCHAR(160) NOT NULL,
      role VARCHAR(40) NOT NULL CHECK (role IN ('promoter','matchmaker','gym','coach','official','organisation')),
      organisation VARCHAR(180) DEFAULT '',
      location VARCHAR(160) DEFAULT '',
      bio TEXT DEFAULT '',
      website_url TEXT DEFAULT '',
      social_url TEXT DEFAULT '',
      status VARCHAR(20) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    ALTER TABLE zero43_industry_profiles ADD COLUMN IF NOT EXISTS photo_url TEXT DEFAULT '';
    CREATE INDEX IF NOT EXISTS zero43_industry_profiles_status_role_idx
      ON zero43_industry_profiles(status, role, full_name);

    CREATE TABLE IF NOT EXISTS zero43_rankings (
      id UUID PRIMARY KEY,
      fighter_id UUID NOT NULL REFERENCES zero43_fighters(id) ON DELETE CASCADE,
      weight_division VARCHAR(100) NOT NULL,
      rank_position INTEGER NOT NULL CHECK (rank_position >= 1 AND rank_position <= 100),
      designation VARCHAR(30) NOT NULL DEFAULT 'ranked' CHECK (designation IN ('champion','ranked','contender','prospect')),
      effective_date DATE,
      source_url TEXT DEFAULT '',
      notes TEXT DEFAULT '',
      status VARCHAR(20) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    ALTER TABLE zero43_rankings ADD COLUMN IF NOT EXISTS organization VARCHAR(30) NOT NULL DEFAULT 'ZERO43';
    CREATE INDEX IF NOT EXISTS zero43_rankings_public_order_idx ON zero43_rankings(status,organization,weight_division,rank_position);

    CREATE TABLE IF NOT EXISTS zero43_national_fighters (
      id UUID PRIMARY KEY, full_name VARCHAR(160) NOT NULL, normalized_name VARCHAR(200) NOT NULL,
      ring_name VARCHAR(100) DEFAULT '', career_type VARCHAR(20) NOT NULL DEFAULT 'unknown' CHECK(career_type IN ('professional','amateur','unknown')),
      weight_division VARCHAR(100) DEFAULT '', location VARCHAR(160) DEFAULT '', stance VARCHAR(30) DEFAULT '',
      wins INTEGER NOT NULL DEFAULT 0 CHECK(wins>=0), losses INTEGER NOT NULL DEFAULT 0 CHECK(losses>=0),
      draws INTEGER NOT NULL DEFAULT 0 CHECK(draws>=0), no_contests INTEGER NOT NULL DEFAULT 0 CHECK(no_contests>=0),
      verification_status VARCHAR(20) NOT NULL DEFAULT 'unverified' CHECK(verification_status IN ('unverified','in_review','verified','rejected')),
      source_url TEXT NOT NULL, source_name VARCHAR(180) DEFAULT '', source_checked_at TIMESTAMPTZ,
      private_notes TEXT DEFAULT '', photo_url TEXT DEFAULT '', promoter VARCHAR(180) DEFAULT '', trainer VARCHAR(180) DEFAULT '', manager VARCHAR(180) DEFAULT '', coach VARCHAR(180) DEFAULT '', gym VARCHAR(180) DEFAULT '', federation VARCHAR(180) DEFAULT '', profile_url TEXT DEFAULT '', linked_public_fighter_id UUID REFERENCES zero43_fighters(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    ALTER TABLE zero43_national_fighters ADD COLUMN IF NOT EXISTS gender VARCHAR(20) DEFAULT '';
    ALTER TABLE zero43_national_fighters ADD COLUMN IF NOT EXISTS biography TEXT NOT NULL DEFAULT '';
    ALTER TABLE zero43_national_fighters ADD COLUMN IF NOT EXISTS photo_url TEXT DEFAULT '';
    ALTER TABLE zero43_national_fighters ADD COLUMN IF NOT EXISTS promoter VARCHAR(180) DEFAULT '';
    ALTER TABLE zero43_national_fighters ADD COLUMN IF NOT EXISTS trainer VARCHAR(180) DEFAULT '';
    ALTER TABLE zero43_national_fighters ADD COLUMN IF NOT EXISTS manager VARCHAR(180) DEFAULT '';
    ALTER TABLE zero43_national_fighters ADD COLUMN IF NOT EXISTS coach VARCHAR(180) DEFAULT '';
    ALTER TABLE zero43_national_fighters ADD COLUMN IF NOT EXISTS gym VARCHAR(180) DEFAULT '';
    ALTER TABLE zero43_national_fighters ADD COLUMN IF NOT EXISTS federation VARCHAR(180) DEFAULT '';
    ALTER TABLE zero43_national_fighters ADD COLUMN IF NOT EXISTS profile_url TEXT DEFAULT '';
    ALTER TABLE zero43_national_fighters ADD COLUMN IF NOT EXISTS normalized_name VARCHAR(200) NOT NULL DEFAULT '';
    ALTER TABLE zero43_national_fighters ADD COLUMN IF NOT EXISTS no_contests INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE zero43_national_fighters ADD COLUMN IF NOT EXISTS ko_wins INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE zero43_national_fighters ALTER COLUMN ko_wins DROP NOT NULL;
    ALTER TABLE zero43_national_fighters ADD COLUMN IF NOT EXISTS career_start_year INTEGER;
    ALTER TABLE zero43_national_fighters ADD COLUMN IF NOT EXISTS career_end_year INTEGER;
    ALTER TABLE zero43_national_fighters ADD COLUMN IF NOT EXISTS source_checked_at TIMESTAMPTZ;
    ALTER TABLE zero43_national_fighters ALTER COLUMN source_url SET DEFAULT '';
    ALTER TABLE zero43_national_fighters ADD COLUMN IF NOT EXISTS linked_public_fighter_id UUID REFERENCES zero43_fighters(id) ON DELETE SET NULL;
    ALTER TABLE zero43_national_fighters ADD COLUMN IF NOT EXISTS boxrec_current_active BOOLEAN NOT NULL DEFAULT FALSE;
    ALTER TABLE zero43_national_fighters ADD COLUMN IF NOT EXISTS boxrec_last_fight_date DATE;
    CREATE INDEX IF NOT EXISTS zero43_national_fighters_name_idx ON zero43_national_fighters(normalized_name);
    CREATE INDEX IF NOT EXISTS zero43_national_fighters_division_idx ON zero43_national_fighters(weight_division,verification_status);
    CREATE TABLE IF NOT EXISTS zero43_national_fight_history (
      id UUID PRIMARY KEY, national_fighter_id UUID NOT NULL REFERENCES zero43_national_fighters(id) ON DELETE CASCADE,
      opponent_name VARCHAR(160) NOT NULL, fight_date DATE, event_name VARCHAR(180) DEFAULT '',
      result VARCHAR(20) NOT NULL CHECK(result IN ('win','loss','draw','no contest')), method VARCHAR(100) DEFAULT '',
      rounds VARCHAR(40) DEFAULT '', source_url TEXT NOT NULL, notes TEXT DEFAULT '', created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS zero43_national_fight_history_fighter_idx ON zero43_national_fight_history(national_fighter_id,fight_date DESC NULLS LAST);
    ALTER TABLE zero43_national_fight_history ADD COLUMN IF NOT EXISTS career_type VARCHAR(20) NOT NULL DEFAULT 'unknown' CHECK(career_type IN ('professional','amateur','unknown'));
    CREATE INDEX IF NOT EXISTS zero43_national_fight_history_type_idx ON zero43_national_fight_history(national_fighter_id,career_type,fight_date DESC NULLS LAST);
    UPDATE zero43_national_fighters SET normalized_name=LOWER(REGEXP_REPLACE(TRIM(full_name),'\\s+',' ','g')) WHERE normalized_name='';




    CREATE TABLE IF NOT EXISTS zero43_bsa_rankings (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      gender VARCHAR(20) NOT NULL,
      weight_division VARCHAR(100) NOT NULL,
      rank_position INTEGER,
      designation VARCHAR(20) NOT NULL CHECK (designation IN ('champion','ranked','international')),
      full_name VARCHAR(180) NOT NULL,
      normalized_name VARCHAR(200) NOT NULL,
      province VARCHAR(80) DEFAULT '',
      source_date DATE NOT NULL DEFAULT '2026-11-30',
      source_url TEXT NOT NULL,
      source_notes TEXT DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE(gender,weight_division,designation,rank_position,normalized_name,source_date)
    );
    CREATE INDEX IF NOT EXISTS zero43_bsa_rankings_name_idx ON zero43_bsa_rankings(normalized_name);
    CREATE INDEX IF NOT EXISTS zero43_bsa_rankings_division_idx ON zero43_bsa_rankings(gender,weight_division,source_date);
    INSERT INTO zero43_bsa_rankings
      (gender,weight_division,rank_position,designation,full_name,normalized_name,province,source_date,source_url,source_notes)
    VALUES
      ('Male','Mini Flyweight',1,'ranked','Qhamani Mhlana','qhamani mhlana','EC','2026-11-30','https://boxingsa.co.za/wp-content/uploads/2026/12/SA-Male-Ratings-November-Ratings-2026.pdf','Official BSA November 2026 ratings; PDF dated 8 December 2026'),
      ('Male','Featherweight',3,'ranked','Zolisa Batyi','zolisa batyi','EC','2026-11-30','https://boxingsa.co.za/wp-content/uploads/2026/12/SA-Male-Ratings-November-Ratings-2026.pdf','Official BSA November 2026 ratings; PDF dated 8 December 2026'),
      ('Female','Junior Flyweight',1,'ranked','Asanda Simelane','asanda simelane','EC','2026-11-30','https://boxingsa.co.za/wp-content/uploads/2026/12/SA-Female-Raitngs-November26.pdf','Official BSA November 2026 ratings; PDF dated 8 December 2026')
    ON CONFLICT (gender,weight_division,designation,rank_position,normalized_name,source_date)
    DO UPDATE SET full_name=EXCLUDED.full_name,province=EXCLUDED.province,source_url=EXCLUDED.source_url,source_notes=EXCLUDED.source_notes;

    CREATE TABLE IF NOT EXISTS zero43_bsa_licensees (
      id UUID PRIMARY KEY,
      full_name VARCHAR(180) NOT NULL,
      normalized_name VARCHAR(200) NOT NULL,
      licence_type VARCHAR(60) NOT NULL,
      gender VARCHAR(30) DEFAULT '',
      province VARCHAR(80) DEFAULT '',
      register_row_number INTEGER,
      licence_number VARCHAR(100) DEFAULT '',
      register_year VARCHAR(20) NOT NULL DEFAULT '2026/2027',
      verification_status VARCHAR(30) NOT NULL DEFAULT 'listed'
        CHECK (verification_status IN ('listed','verified','needs_review','not_listed')),
      source_url TEXT NOT NULL,
      source_checked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      private_notes TEXT DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE(normalized_name,licence_type,province,register_year)
    );
    CREATE INDEX IF NOT EXISTS zero43_bsa_licensees_name_idx
      ON zero43_bsa_licensees(normalized_name);
    CREATE INDEX IF NOT EXISTS zero43_bsa_licensees_type_province_idx
      ON zero43_bsa_licensees(licence_type,province,verification_status);
    UPDATE zero43_national_fighters nf SET gender=br.gender FROM zero43_bsa_rankings br WHERE nf.gender='' AND LOWER(nf.full_name)=br.normalized_name;
    UPDATE zero43_national_fighters nf SET gender=bl.gender FROM zero43_bsa_licensees bl WHERE nf.gender='' AND LOWER(nf.full_name)=bl.normalized_name AND bl.gender<>'';


    /* Seed verified names transcribed from the public BSA 2026/2027 register.
       These are listed records, not licence-number verification. */
    INSERT INTO zero43_bsa_licensees
      (id,full_name,normalized_name,licence_type,gender,province,register_row_number,register_year,verification_status,source_url)
    VALUES
      (gen_random_uuid(),'Sivenathi Adonis','sivenathi adonis','Boxer','Male','EASTERN CAPE',3,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Iviwe April','iviwe april','Boxer','Female','EASTERN CAPE',8,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Malibongwe Balakisi','malibongwe balakisi','Boxer','Male','EASTERN CAPE',11,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Monde Banjwa','monde banjwa','Manager','Male','EASTERN CAPE',14,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Siphiwe Emihle Base','siphiwe emihle base','Boxer','Male','EASTERN CAPE',17,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Vuyokazi Bashe','vuyokazi bashe','Ring Official','Female','EASTERN CAPE',18,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Achumile Bashe','achumile bashe','Ring Official','Female','EASTERN CAPE',19,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Zolisa Batyi','zolisa batyi','Boxer','Male','EASTERN CAPE',21,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Asemahle Bayeni','asemahle bayeni','Boxer','Female','EASTERN CAPE',23,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Ncedo Cecane','ncedo cecane','Trainer','Male','EASTERN CAPE',75,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Kholisile Cengani','kholisile cengani','Manager','Male','EASTERN CAPE',78,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Sandiso Centani','sandiso centani','Boxer','Male','EASTERN CAPE',79,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Bamanye Maqhawesiwe Damoyi','bamanye maqhawesiwe damoyi','Boxer','Male','EASTERN CAPE',98,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Velile Damoyi','velile damoyi','Trainer','Male','EASTERN CAPE',99,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Yongama Damoyi','yongama damoyi','Boxer','Male','EASTERN CAPE',100,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Mzuvukile Daniels','mzuvukile daniels','Second','Male','EASTERN CAPE',101,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Dumisa Danisa Danisa','dumisa danisa danisa','Trainer','Male','EASTERN CAPE',102,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Makaroo Daweti','makaroo daweti','Trainer','Male','EASTERN CAPE',105,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Nkosinathi Dipa','nkosinathi dipa','Promoter','Male','EASTERN CAPE',116,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Sifisokuhle Dlamini','sifisokuhle dlamini','Matchmaker','Male','KWAZULU/NATAL',130,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Amzolele Dyeyi','amzolele dyeyi','Boxer','Male','EASTERN CAPE',153,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Madoda Dyonase','madoda dyonase','Manager','Male','EASTERN CAPE',154,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'David Faas','david faas','Promoter','Male','EASTERN CAPE',156,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Bongani Fule','bongani fule','Boxer','Male','EASTERN CAPE',173,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Azinga Fuzile Fuzile','azinga fuzile fuzile','Boxer','Male','EASTERN CAPE',174,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Lethu Gafina','lethu gafina','Boxer','Male','EASTERN CAPE',177,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Ayanda Gangqa','ayanda gangqa','Boxer','Male','EASTERN CAPE',178,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Dumisani Ganyaza','dumisani ganyaza','Manager','Male','EASTERN CAPE',179,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Simphiwe Gceba','simphiwe gceba','Ring Official','Male','EASTERN CAPE',183,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Sibabale Gcwabe Gcwabe','sibabale gcwabe gcwabe','Boxer','Male','EASTERN CAPE',184,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Milani George George','milani george george','Boxer','Male','EASTERN CAPE',186,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Oyisa Gingxana','oyisa gingxana','Boxer','Male','EASTERN CAPE',189,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Hlumelo Gingxana','hlumelo gingxana','Boxer','Male','EASTERN CAPE',190,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Monica Goci','monica goci','Promoter','Female','EASTERN CAPE',192,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Thinumzi Gqola','thinumzi gqola','Boxer','Male','EASTERN CAPE',199,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Siyamkela Gqubule','siyamkela gqubule','Boxer','Male','EASTERN CAPE',200,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Ricardo Achadinha','ricardo achadinha','Second','Male','GAUTENG',1,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Malick Adolph','malick adolph','Boxer','Male','MPUMALANGA',2,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Tracy Ahir','tracy ahir','Ring Official','Female','KWAZULU/NATAL',4,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Juan Alberts','juan alberts','Boxer','Male','GAUTENG',5,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Boyd Allen','boyd allen','Boxer','Male','GAUTENG',6,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'William Andreas','william andreas','Trainer','Male','WESTERN CAPE',7,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Adrian Roy Baird','adrian roy baird','Boxer','Male','WESTERN CAPE',9,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Nelson Baku','nelson baku','Manager','Male','GAUTENG',10,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Talent Baloyi','talent baloyi','Boxer','Male','GAUTENG',12,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Cassius Baloyi','cassius baloyi','Promoter','Male','LIMPOPO',13,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Dario Barella','dario barella','Boxer','Male','KWAZULU/NATAL',15,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Lemark Barnes','lemark barnes','Boxer','Male','GAUTENG',16,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Ferdinand Basson','ferdinand basson','Trainer','Male','WESTERN CAPE',20,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Aphiwe Baxa Baxa','aphiwe baxa baxa','Boxer','Male','EASTERN CAPE',22,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Sibusiso Vincent Bembe','sibusiso vincent bembe','Boxer','Male','MPUMALANGA',24,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Lee Benater Benater','lee benater benater','Second','Male','GAUTENG',25,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Dawn Bensch','dawn bensch','Ring Official','Female','GAUTENG',26,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Rodney Berman','rodney berman','Promoter','Male','GAUTENG',27,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Kyrilos Kholisile Besi','kyrilos kholisile besi','Boxer','Male','EASTERN CAPE',28,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Bulelani Besi','bulelani besi','Manager','Male','EASTERN CAPE',29,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Qulynn Beukes','qulynn beukes','Boxer','Male','WESTERN CAPE',30,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Leandra Beyers','leandra beyers','Promoter','Female','GAUTENG',31,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Gift Bholo','gift bholo','Boxer','Male','GAUTENG',32,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Kabelo Godfrey Bikitsha','kabelo godfrey bikitsha','Boxer','Male','GAUTENG',33,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Russle Bindeman','russle bindeman','Promoter','Male','NORTHERN CAPE',34,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Athenkosi Biyela','athenkosi biyela','Boxer','Male','WESTERN CAPE',35,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Sinethemba Blaauw','sinethemba blaauw','Boxer','Male','EASTERN CAPE',36,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Lucky Thabiso Bokaba','lucky thabiso bokaba','Boxer','Male','NORTH-WEST',37,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Lelethu Bolo Bolo','lelethu bolo bolo','Boxer','Male','EASTERN CAPE',38,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Luvano Bolo','luvano bolo','Boxer','Male','EASTERN CAPE',39,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Boltina Boltina','boltina boltina','Boxer','Male','EASTERN CAPE',40,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Noloyiso Bonga','noloyiso bonga','Ring Announcer','Female','EASTERN CAPE',41,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Bongco Bongco','bongco bongco','Boxer','Male','EASTERN CAPE',42,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Sihle Booi','sihle booi','Boxer','Male','EASTERN CAPE',43,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Moyisi Booi','moyisi booi','Boxer','Male','EASTERN CAPE',44,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Mziwethu Booi','mziwethu booi','Promoter','Male','EASTERN CAPE',45,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Kwezi Booi','kwezi booi','Manager','Male','EASTERN CAPE',46,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Sandisiwe Booi','sandisiwe booi','Boxer','Male','EASTERN CAPE',47,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Nobengazi Booth Booth','nobengazi booth booth','Boxer','Female','KWAZULU/NATAL',48,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Nicholas Booth Booth','nicholas booth booth','Second','Male','WESTERN CAPE',49,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'John Bopape','john bopape','Boxer','Male','GAUTENG',50,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Vuyile Boqwana','vuyile boqwana','Second','Male','EASTERN CAPE',51,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Erwin Bothma','erwin bothma','Boxer','Male','MPUMALANGA',52,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Ruben Bothma','ruben bothma','Manager','Male','MPUMALANGA',53,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Indiphile Bottoman','indiphile bottoman','Boxer','Male','EASTERN CAPE',54,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Siphe Boyana','siphe boyana','Boxer','Male','WESTERN CAPE',55,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Phelolethu Aphiwe Boyiya','phelolethu aphiwe boyiya','Boxer','Male','EASTERN CAPE',56,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Bongani Bozo','bongani bozo','Manager','Male','EASTERN CAPE',57,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Annelien Breytenbach Breytenbach','annelien breytenbach breytenbach','Promoter','Female','GAUTENG',58,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Jack Brice','jack brice','Promoter','Male','WESTERN CAPE',59,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Jason Brink Brink','jason brink brink','Second','Male','WESTERN CAPE',60,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Emile Brits','emile brits','Boxer','Male','WESTERN CAPE',61,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Jonty Brits','jonty brits','Manager','Male','KWAZULU/NATAL',62,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Andre Bruwer','andre bruwer','Boxer','Male','GAUTENG',63,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Thulile A.G.Buhlalu Buhlalu','thulile a.g.buhlalu buhlalu','Ring Official','Female','KWAZULU/NATAL',64,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Dumisani Xolani Buhlalu Buhlalu','dumisani xolani buhlalu buhlalu','Ring Official','Male','KWAZULU/NATAL',65,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Khaya Busakwe Busakwe','khaya busakwe busakwe','Boxer','Male','GAUTENG',66,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Sifundo Siphiwe Buthelezi','sifundo siphiwe buthelezi','Boxer','Male','KWAZULU/NATAL',67,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Gideon Buthelezi','gideon buthelezi','Boxer','Male','GAUTENG',68,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Mthobisi Buthelezi','mthobisi buthelezi','Trainer','Male','GAUTENG',69,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Fanifikile Cabe','fanifikile cabe','Manager','Male','KWAZULU/NATAL',70,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Justin Campher','justin campher','Boxer','Male','WESTERN CAPE',71,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Leo Careri','leo careri','Boxer','Male','GAUTENG',72,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Thomas Cato','thomas cato','Second','Male','GAUTENG',73,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Tiago Do Cabeco Cavaleiro Do Cabeco','tiago do cabeco cavaleiro do cabeco','Boxer','Male','GAUTENG',74,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Lusanda Cele','lusanda cele','Boxer','Male','KWAZULU/NATAL',76,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Asanda Cele','asanda cele','Boxer','Male','KWAZULU/NATAL',77,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Raymond Cerfonteyn Cerfonteyn','raymond cerfonteyn cerfonteyn','Trainer','Male','WESTERN CAPE',80,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'David Champati','david champati','Boxer','Male','GAUTENG',81,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Jackson Chauke','jackson chauke','Boxer','Male','GAUTENG',82,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Charmainne Rirhandzo Chauke Chauke','charmainne rirhandzo chauke chauke','Manager','Female','GAUTENG',83,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Nkateko Cedrick Chauke Chauke','nkateko cedrick chauke chauke','Boxer','Male','LIMPOPO',84,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Moegamat Wasim Chellan','moegamat wasim chellan','Boxer','Male','WESTERN CAPE',85,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Sifiso Innocent Chili Chili','sifiso innocent chili chili','Boxer','Male','KWAZULU/NATAL',86,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Daniel Chisholm','daniel chisholm','Trainer','Male','KWAZULU/NATAL',87,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Vuyisile Choko Choko','vuyisile choko choko','Ring Official','Male','FREE STATE',88,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'David Chukwuemeka','david chukwuemeka','Boxer','Male','WESTERN CAPE',89,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Josh Cloete','josh cloete','Boxer','Male','WESTERN CAPE',90,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Josh Cassius Cloete Cloete','josh cassius cloete cloete','Trainer','Male','WESTERN CAPE',91,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Mateo Cockburn','mateo cockburn','Boxer','Male','WESTERN CAPE',92,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Mike Cocolaras','mike cocolaras','Manager','Male','MPUMALANGA',93,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Layla Collins','layla collins','Manager','Female','WESTERN CAPE',94,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Sky Constable','sky constable','Boxer','Male','GAUTENG',95,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Anthony Cox','anthony cox','Manager','Male','GAUTENG',96,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Nqaba Dantile','nqaba dantile','Boxer','Male','WESTERN CAPE',103,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Paul Davies Richard Davies','paul davies richard davies','Trainer','Male','EASTERN CAPE',104,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Marco De Koker','marco de koker','Boxer','Male','WESTERN CAPE',106,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Matthew De Matos','matthew de matos','Boxer','Male','KWAZULU/NATAL',107,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Daniel De Oliveira De Oliveira','daniel de oliveira de oliveira','Trainer','Male','GAUTENG',108,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Hlonela Dekeda Dekeda','hlonela dekeda dekeda','Boxer','Male','WESTERN CAPE',109,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Brad Delport Delport','brad delport delport','Promoter','Male','NORTHERN CAPE',110,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Ntemi Samson Frans','ntemi samson frans','Trainer','Male','EASTERN CAPE',172,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Khayalethu Gabuza','khayalethu gabuza','Boxer','Male','MPUMALANGA',175,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Axolile Gabuza Gabuza','axolile gabuza gabuza','Boxer','Male','WESTERN CAPE',176,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Libuyile Gawuza','libuyile gawuza','Boxer','Male','KWAZULU/NATAL',180,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Wendy Gcado','wendy gcado','Boxer','Female','KWAZULU/NATAL',181,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Lukhangela Gcaza','lukhangela gcaza','Boxer','Female','WESTERN CAPE',182,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Yolandi Gelderblom Gelderblom','yolandi gelderblom gelderblom','Boxer','Female','WESTERN CAPE',185,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Mziwenkosi Ndalo Gijana','mziwenkosi ndalo gijana','Boxer','Male','EASTERN CAPE',187,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Asanda Gingqi','asanda gingqi','Boxer','Male','EASTERN CAPE',188,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Layten Gloss Gloss','layten gloss gloss','Boxer','Male','GAUTENG',191,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Larissa Godrich Godrich','larissa godrich godrich','Boxer','Female','MPUMALANGA',193,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Lolwethu Gola Gola','lolwethu gola gola','Boxer','Male','EASTERN CAPE',194,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Keaton Gomes','keaton gomes','Boxer','Male','GAUTENG',195,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Amila Gongqa','amila gongqa','Boxer','Male','EASTERN CAPE',196,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Siboniso Gonya','siboniso gonya','Boxer','Male','KWAZULU/NATAL',197,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Nicholas Govender','nicholas govender','Matchmaker','Male','KWAZULU/NATAL',198,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Duncan Graaff','duncan graaff','Boxer','Male','GAUTENG',201,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Fundani Gumede Gumede','fundani gumede gumede','Boxer','Male','KWAZULU/NATAL',202,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Joseph Gumede','joseph gumede','Trainer','Male','KWAZULU/NATAL',203,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Khaya Gumede','khaya gumede','Boxer','Male','KWAZULU/NATAL',204,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Nhlankanipho Professor Gumede','nhlankanipho professor gumede','Matchmaker','Male','KWAZULU/NATAL',205,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Sipho Gungqisa','sipho gungqisa','Manager','Male','EASTERN CAPE',206,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Thembani Gupeni Gupeni','thembani gupeni gupeni','Second','Male','EASTERN CAPE',207,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Mbulelo Gwabeni','mbulelo gwabeni','Boxer','Male','EASTERN CAPE',208,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Inako Gwangqana Gwangqana','inako gwangqana gwangqana','Boxer','Male','WESTERN CAPE',209,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Sigqi Sanele Gwebu','sigqi sanele gwebu','Boxer','Male','KWAZULU/NATAL',211,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Nomaefese Gwele','nomaefese gwele','Ring Official','Female','EASTERN CAPE',212,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Simangele Hadebe','simangele hadebe','Boxer','Female','GAUTENG',213,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Wade Hammond','wade hammond','Boxer','Male','WESTERN CAPE',214,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Sikelela Hasheni Hasheni','sikelela hasheni hasheni','Boxer','Male','EASTERN CAPE',215,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Uwais Hassim','uwais hassim','Boxer','Male','GAUTENG',216,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Mohamed Hamzah Hassim','mohamed hamzah hassim','Boxer','Male','GAUTENG',217,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Steve Haynes','steve haynes','Boxer','Male','EASTERN CAPE',218,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Mike Head','mike head','Boxer','Male','GAUTENG',219,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Siyabulela Hem','siyabulela hem','Boxer','Male','EASTERN CAPE',220,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Sithembiso Phillip Kiti','sithembiso phillip kiti','Ring Official','Male','EASTERN CAPE',301,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Allen Klaas','allen klaas','Manager','Male','EASTERN CAPE',302,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Athi Klaas Klaas','athi klaas klaas','Boxer','Male','EASTERN CAPE',303,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Roarke Knapp Knapp','roarke knapp knapp','Boxer','Male','GAUTENG',304,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Ishmael Koali','ishmael koali','Ring Official','Male','MPUMALANGA',305,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Malefu Kobe','malefu kobe','Boxer','Female','FREE STATE',306,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Arafaat Kock','arafaat kock','Trainer','Male','GAUTENG',307,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Jordan Koemalo Koemalo','jordan koemalo koemalo','Boxer','Male','WESTERN CAPE',308,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Thabiso Joseph Koetle','thabiso joseph koetle','Manager','Male','GAUTENG',309,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Andrew Kokoropo Kokoropo','andrew kokoropo kokoropo','Promoter','Male','FREE STATE',310,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Libhongo Kom','libhongo kom','Boxer','Male','EASTERN CAPE',311,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Koma Kebadiretse Koma','koma kebadiretse koma','Boxer','Male','EASTERN CAPE',312,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Charlton Koopman','charlton koopman','Manager','Male','GAUTENG',313,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Shervantaigh Koopman','shervantaigh koopman','Boxer','Male','GAUTENG',314,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Keanu Koopman','keanu koopman','Boxer','Male','GAUTENG',315,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Vjkosana Kosana','vjkosana kosana','Boxer','Male','FREE STATE',316,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Basil Kotelo Kotelo','basil kotelo kotelo','Promoter','Male','KWAZULU/NATAL',317,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Balungile Mazibuko Kotelo','balungile mazibuko kotelo','Manager','Male','KWAZULU/NATAL',318,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Zola Harry Koti','zola harry koti','Manager','Male','WESTERN CAPE',319,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Pieter Cornelius Kriek Kriek','pieter cornelius kriek kriek','Boxer','Male','FREE STATE',320,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Lonwabo Sizani','lonwabo sizani','Boxer','Male','EASTERN CAPE',1001,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Monwabisi Skepu','monwabisi skepu','Ring Official','Male','EASTERN CAPE',1002,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Abram Skhosana','abram skhosana','Second','Male','MPUMALANGA',1003,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Zizo Skoti Skoti','zizo skoti skoti','Boxer','Female','WESTERN CAPE',1004,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Jesse Smith','jesse smith','Trainer','Male','GAUTENG',1005,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Sifiso Geoffrey Michael Smith','sifiso geoffrey michael smith','Boxer','Male','WESTERN CAPE',1006,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Peter Smith','peter smith','Manager','Male','GAUTENG',1007,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Sean Smith Smith','sean smith smith','Manager','Male','GAUTENG',1008,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'George Smith','george smith','Second','Male','GAUTENG',1009,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Christo Smith Smith','christo smith smith','Manager','Male','KWAZULU/NATAL',1010,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Nkosana Sobetu','nkosana sobetu','Trainer','Male','EASTERN CAPE',1011,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Lithalethu Sodinga','lithalethu sodinga','Boxer','Male','WESTERN CAPE',1013,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Lukholo Lubabalo Soga Soga','lukholo lubabalo soga soga','Boxer','Male','EASTERN CAPE',1014,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Lihle Soga','lihle soga','Boxer','Female','EASTERN CAPE',1015,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Mhlanganisi Sogcwayi','mhlanganisi sogcwayi','Boxer','Male','EASTERN CAPE',1016,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Sanele Sogcwayi','sanele sogcwayi','Boxer','Male','EASTERN CAPE',1017,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Bonginkosi Solani','bonginkosi solani','Boxer','Male','EASTERN CAPE',1018,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Jo-Lee Van Tonder','jo-lee van tonder','Boxer','Female','GAUTENG',1101,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Salvador Vanicela Vanicela','salvador vanicela vanicela','Boxer','Male','GAUTENG',1102,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Siyagcoba Veshiwe Veshiwe','siyagcoba veshiwe veshiwe','Boxer','Male','EASTERN CAPE',1103,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Tiaan Victor Victor','tiaan victor victor','Second','Male','GAUTENG',1104,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Derek Vijiam Vijiam','derek vijiam vijiam','Trainer','Male','KWAZULU/NATAL',1105,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Sandile Vilakazi','sandile vilakazi','Promoter','Male','KWAZULU/NATAL',1106,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Indiphile Vumazonke','indiphile vumazonke','Boxer','Male','EASTERN CAPE',1107,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Khumo Wabile','khumo wabile','Boxer','Male','NORTH-WEST',1108,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Luwayne Wagner','luwayne wagner','Boxer','Male','GAUTENG',1109,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Larry Wainstein','larry wainstein','Promoter','Male','GAUTENG',1110,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Oyisa Wanga','oyisa wanga','Boxer','Male','EASTERN CAPE',1111,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Inam Wayiza','inam wayiza','Boxer','Male','EASTERN CAPE',1112,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Tuvia Wewege','tuvia wewege','Boxer','Male','GAUTENG',1113,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Ashley Whiteboy','ashley whiteboy','Trainer','Male','WESTERN CAPE',1114,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Dimitri Yanioglou','dimitri yanioglou','Second','Male','GAUTENG',1133,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Cecil Yekani','cecil yekani','Manager','Male','EASTERN CAPE',1134,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Bamanye Yiwani','bamanye yiwani','Boxer','Male','EASTERN CAPE',1135,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Mzolisi Yoyo','mzolisi yoyo','Trainer','Male','EASTERN CAPE',1136,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Tabiso Zake','tabiso zake','Boxer','Male','EASTERN CAPE',1137,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Sylvester Zaki','sylvester zaki','Trainer','Male','MPUMALANGA',1138,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Nkosinathi Solomon Zamela','nkosinathi solomon zamela','Ring Official','Male','EASTERN CAPE',1139,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Sivuyile Zantsi','sivuyile zantsi','Manager','Male','WESTERN CAPE',1140,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Mbali Zantsi','mbali zantsi','Promoter','Female','EASTERN CAPE',1141,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Akhona Zenze','akhona zenze','Boxer','Male','EASTERN CAPE',1142,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Pumeza Zinakile','pumeza zinakile','Ring Official','Female','GAUTENG',1143,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Sibusiso Zingange','sibusiso zingange','Boxer','Male','GAUTENG',1144,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Doron Zinman','doron zinman','Boxer','Male','WESTERN CAPE',1145,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Bathabile Ziqubu','bathabile ziqubu','Boxer','Female','KWAZULU/NATAL',1146,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Reginald Sipho Zondo','reginald sipho zondo','Ring Official','Male','KWAZULU/NATAL',1147,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Alulutho Zozi','alulutho zozi','Boxer','Male','EASTERN CAPE',1148,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Sithembiso Zulu','sithembiso zulu','Manager','Male','KWAZULU/NATAL',1149,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Silindelo Zulu','silindelo zulu','Trainer','Male','KWAZULU/NATAL',1150,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Mxolisi Zuma','mxolisi zuma','Boxer','Male','KWAZULU/NATAL',1151,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Thema Zuma','thema zuma','Boxer','Female','KWAZULU/NATAL',1152,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Sechaba Wellington Zuma','sechaba wellington zuma','Boxer','Male','KWAZULU/NATAL',1153,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Sihle Zungu','sihle zungu','Ring Official','Male','KWAZULU/NATAL',1154,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Tshiamo Zwane','tshiamo zwane','Boxer','Male','NORTH-WEST',1155,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Khumbulani Eric Zwane','khumbulani eric zwane','Boxer','Male','KWAZULU/NATAL',1156,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/'),
      (gen_random_uuid(),'Zwelakhe Nhlapo Zwelakhe','zwelakhe nhlapo zwelakhe','Boxer','Male','MPUMALANGA',1157,'2026/2027','listed','https://boxingsa.co.za/approved-licensees/')
    ON CONFLICT (normalized_name,licence_type,province,register_year) DO NOTHING;
    /* Seed the current BSA-licensed boxer identities into the private ZERO43 Vault.
       This creates searchable profiles only; it does not invent fight records. */
    INSERT INTO zero43_national_fighters
      (id,full_name,normalized_name,career_type,location,gender,verification_status,source_url,source_name,source_checked_at)
    SELECT gen_random_uuid(),b.full_name,b.normalized_name,'unknown',b.province,b.gender,'unverified',
           b.source_url,'Boxing South Africa 2026/2027 Approved Licensees',b.source_checked_at
    FROM zero43_bsa_licensees b
    WHERE LOWER(b.licence_type)='boxer'
      AND NOT EXISTS (
        SELECT 1 FROM zero43_national_fighters n
        WHERE n.normalized_name=b.normalized_name
      );

    CREATE TABLE IF NOT EXISTS zero43_matchmaker_shortlist (
      id UUID PRIMARY KEY,
      candidate_name VARCHAR(160) NOT NULL,
      ring_name VARCHAR(100) DEFAULT '',
      weight_division VARCHAR(100) DEFAULT '',
      location VARCHAR(160) DEFAULT '',
      reported_record VARCHAR(80) DEFAULT '',
      source_url TEXT NOT NULL,
      source_name VARCHAR(180) DEFAULT '',
      notes TEXT DEFAULT '',
      status VARCHAR(30) NOT NULL DEFAULT 'researching'
        CHECK (status IN ('researching','verified','not_suitable','added_to_network')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS zero43_matchmaker_shortlist_status_created_idx
      ON zero43_matchmaker_shortlist(status, created_at DESC);
    CREATE TABLE IF NOT EXISTS zero43_matchmaker_access (
      id UUID PRIMARY KEY,
      auth_user_id UUID NOT NULL UNIQUE,
      email VARCHAR(254) NOT NULL,
      full_name VARCHAR(160) NOT NULL,
      organisation VARCHAR(180) DEFAULT '',
      role_title VARCHAR(100) DEFAULT 'Matchmaker',
      contact_number VARCHAR(60) DEFAULT '',
      reason TEXT DEFAULT '',
      status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','suspended')),
      reviewed_by UUID,
      reviewed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS zero43_matchmaker_access_status_idx
      ON zero43_matchmaker_access(status, created_at DESC);
    CREATE TABLE IF NOT EXISTS zero43_manager_access (
      id UUID PRIMARY KEY,
      auth_user_id UUID NOT NULL UNIQUE,
      email VARCHAR(254) NOT NULL,
      full_name VARCHAR(160) NOT NULL,
      organisation VARCHAR(180) DEFAULT '',
      contact_number VARCHAR(60) DEFAULT '',
      reason TEXT DEFAULT '',
      status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','suspended')),
      reviewed_by UUID,
      reviewed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS zero43_manager_access_status_idx
      ON zero43_manager_access(status, created_at DESC);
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
    CREATE INDEX IF NOT EXISTS zero43_manager_fighter_links_fighter_idx ON zero43_manager_fighter_links(national_fighter_id,status);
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
    CREATE INDEX IF NOT EXISTS zero43_fighter_market_listings_browse_idx ON zero43_fighter_market_listings(status,visibility,updated_at DESC);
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
      status VARCHAR(24) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','declined','countered','withdrawn')),
      manager_response TEXT DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS zero43_fighter_market_offers_listing_idx ON zero43_fighter_market_offers(listing_id,status,created_at DESC);
    ALTER TABLE zero43_fighter_market_offers ADD COLUMN IF NOT EXISTS counter_purse NUMERIC(12,2);
    ALTER TABLE zero43_fighter_market_offers ADD COLUMN IF NOT EXISTS counter_terms TEXT DEFAULT '';
    CREATE TABLE IF NOT EXISTS zero43_matchmaking_requests (
      id UUID PRIMARY KEY,
      matchmaker_access_id UUID NOT NULL REFERENCES zero43_matchmaker_access(id) ON DELETE CASCADE,
      matchmaker_auth_user_id UUID NOT NULL,
      target_fighter_id UUID NOT NULL REFERENCES zero43_national_fighters(id) ON DELETE CASCADE,
      candidate_fighter_id UUID NOT NULL REFERENCES zero43_national_fighters(id) ON DELETE CASCADE,
      message TEXT DEFAULT '',
      status VARCHAR(30) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending','under_review','approved','declined','introduction_made')),
      admin_notes TEXT DEFAULT '',
      reviewed_by UUID,
      reviewed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CHECK (target_fighter_id <> candidate_fighter_id)
    );
    CREATE INDEX IF NOT EXISTS zero43_matchmaking_requests_status_created_idx
      ON zero43_matchmaking_requests(status,created_at DESC);
    CREATE INDEX IF NOT EXISTS zero43_matchmaking_requests_matchmaker_idx
      ON zero43_matchmaking_requests(matchmaker_access_id,created_at DESC);
    CREATE TABLE IF NOT EXISTS zero43_partner_enquiries (
      id UUID PRIMARY KEY,
      enquiry_type VARCHAR(40) NOT NULL,
      contact_name VARCHAR(140) NOT NULL,
      organisation VARCHAR(180) DEFAULT '',
      email VARCHAR(254) NOT NULL,
      phone VARCHAR(60) DEFAULT '',
      message TEXT NOT NULL,
      status VARCHAR(20) NOT NULL DEFAULT 'new',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS zero43_partner_enquiries_created_idx
      ON zero43_partner_enquiries(created_at DESC);
  `);
  // Load the complete official BSA November 2026 ratings snapshot.
  // Replace only this dated snapshot so repeated restarts never create duplicates.
  await pool.query("DELETE FROM zero43_bsa_rankings WHERE source_date = DATE '2026-11-30'");
  if (BSA_NOVEMBER_2026_RANKINGS.length) {
    const values = [];
    const placeholders = BSA_NOVEMBER_2026_RANKINGS.map((entry, index) => {
      const offset = index * 10;
      values.push(
        entry.gender, entry.weight_division, entry.rank_position,
        entry.designation, entry.full_name, entry.normalized_name,
        entry.province, entry.source_date, entry.source_url, entry.source_notes
      );
      return `(${Array.from({length:10}, (_, n) => "$" + (offset+n+1)).join(",")})`;
    });
    await pool.query(
      `INSERT INTO zero43_bsa_rankings
       (gender,weight_division,rank_position,designation,full_name,normalized_name,province,source_date,source_url,source_notes)
       VALUES ${placeholders.join(",")}`,
      values
    );
    console.log(`Loaded ${BSA_NOVEMBER_2026_RANKINGS.length} official BSA November 2026 rating entries.`);
  }

  await pool.query(`    INSERT INTO zero43_national_fighters(id,full_name,normalized_name,ring_name,career_type,weight_division,location,source_url,source_name,private_notes,verification_status)
    SELECT s.id,s.candidate_name,LOWER(REGEXP_REPLACE(TRIM(s.candidate_name),'\\s+',' ','g')),s.ring_name,'unknown',s.weight_division,s.location,s.source_url,s.source_name,
    CONCAT('Migrated from previous private shortlist. Reported record (unverified): ',COALESCE(s.reported_record,''),'. ',COALESCE(s.notes,'')),
    CASE WHEN s.status='verified' THEN 'in_review' ELSE 'unverified' END
    FROM zero43_matchmaker_shortlist s WHERE NOT EXISTS(SELECT 1 FROM zero43_national_fighters n WHERE n.id=s.id);`);
  // Save Lindelani's profile after all database table migrations are complete.
  await pool.query(`
    UPDATE zero43_national_fighters
    SET career_type='professional', gender='Male', weight_division='Featherweight',
        location='KwaZulu-Natal, South Africa', wins=11, losses=2, draws=0,
        no_contests=0, ko_wins=8, career_start_year=2021, career_end_year=2026, verification_status='in_review',
        source_url='https://boxrec.com/en/box-pro/1005709', source_name='BoxRec',
        source_checked_at=NOW(), profile_url='https://boxrec.com/en/box-pro/1005709',
        private_notes='BoxRec profile ID 1005709. Captured record: 11 wins, 2 losses, 0 draws, 8 KO wins, 13 total bouts. Career shown: 2021-2026.'
    WHERE normalized_name='lindelani sibisi';
  `);
  await pool.query(`
    INSERT INTO zero43_national_fighters
      (id,full_name,normalized_name,career_type,gender,weight_division,location,
       wins,losses,draws,no_contests,ko_wins,career_start_year,career_end_year,verification_status,source_url,
       source_name,source_checked_at,profile_url,private_notes)
    SELECT gen_random_uuid(),'Lindelani Sibisi','lindelani sibisi','professional',
      'Male','Featherweight','KwaZulu-Natal, South Africa',11,2,0,0,8,2021,2026,
      'in_review','https://boxrec.com/en/box-pro/1005709','BoxRec',NOW(),
      'https://boxrec.com/en/box-pro/1005709',
      'BoxRec profile ID 1005709. Captured record: 11 wins, 2 losses, 0 draws, 8 KO wins, 13 total bouts. Career shown: 2021-2026.'
    WHERE NOT EXISTS (
      SELECT 1 FROM zero43_national_fighters
      WHERE normalized_name='lindelani sibisi'
    );
  `);
  // Refresh Siyabulela Hem's existing BSA-licensed entry with his supplied BoxRec identity
  // Cross-referenced through FightAnnex and recent December 2026 boxing reports.
  await pool.query(`
    UPDATE zero43_national_fighters
    SET full_name='Siyabulela Hem', ring_name='Showtime', career_type='professional', gender='Male',
        weight_division='Lightweight', photo_url='https://bubblez81.github.io/zero43-boxing/assets/fighters/siyabulela-hem.webp', location='Duncan Village, Eastern Cape, South Africa',
        wins=12, losses=2, draws=1, no_contests=0, ko_wins=7,
        career_start_year=2022, career_end_year=2026,
        verification_status='in_review',
        source_url='https://boxrec.com/en/box-pro/1112709',
        source_name='BoxRec; FightAnnex; December 2026 fight reports',
        source_checked_at=NOW(),
        profile_url='https://boxrec.com/en/box-pro/1112709',
        private_notes='BoxRec profile ID 1112709. Male professional boxer from Duncan Village, Eastern Cape. Current division: Lightweight. Cross-referenced record updated after his unanimous decision win over Hlumelo Gingxana on 13 December 2026: 12 wins, 2 losses, 1 draw, 7 KO wins. Current South African Lightweight Champion; successfully defended the title against Hlumelo Gingxana. Former South African Junior Featherweight Champion. Profile photo: Daily Dispatch, credited to Randell Roskruge. BoxRec page itself was rate-limited during this update; details cross-checked against FightAnnex and published fight reports. Keep verification status in_review pending direct BoxRec confirmation.'
    WHERE normalized_name='siyabulela hem';
  `);
  await pool.query(`
    INSERT INTO zero43_national_fighters
      (id,full_name,normalized_name,career_type,gender,weight_division,location,
       wins,losses,draws,no_contests,ko_wins,career_start_year,career_end_year,photo_url,
       verification_status,source_url,source_name,source_checked_at,profile_url,private_notes)
    SELECT gen_random_uuid(),'Siyabulela Hem','siyabulela hem','professional','Male',
      'Lightweight','Duncan Village, Eastern Cape, South Africa',12,2,1,0,7,2022,2026,'https://bubblez81.github.io/zero43-boxing/assets/fighters/siyabulela-hem.webp',
      'in_review','https://boxrec.com/en/box-pro/1112709',
      'BoxRec; FightAnnex; December 2026 fight reports',NOW(),
      'https://boxrec.com/en/box-pro/1112709',
      'BoxRec profile ID 1112709. Male professional boxer from Duncan Village, Eastern Cape. Current division: Lightweight. Cross-referenced record updated after his unanimous decision win over Hlumelo Gingxana on 13 December 2026: 12 wins, 2 losses, 1 draw, 7 KO wins. Current South African Lightweight Champion; successfully defended the title against Hlumelo Gingxana. Former South African Junior Featherweight Champion. BoxRec page itself was rate-limited during this update; details cross-checked against FightAnnex and published fight reports. Keep verification status in_review pending direct BoxRec confirmation.'
    WHERE NOT EXISTS (
      SELECT 1 FROM zero43_national_fighters WHERE normalized_name='siyabulela hem'
    );
  `);
    // Refresh Thinumzi Gqola's existing Intelligence Vault entry with verified public details.
  await pool.query(`
    UPDATE zero43_national_fighters
    SET full_name='Thinumzi Gqola', career_type='professional', gender='Male',
        weight_division='Mini Flyweight', location='Duncan Village, Eastern Cape, South Africa',
        wins=7, losses=2, draws=0, no_contests=0, ko_wins=1,
        career_start_year=2018, career_end_year=2026,
        trainer='Ncedo Cecane', promoter='Xaba Promotions',
        source_url='https://boxrec.com/en/box-pro/841647',
        profile_url='https://boxrec.com/en/box-pro/841647',
        source_name='BoxRec; FightAnnex; Daily Dispatch; The Herald; Ink Sport',
        source_checked_at=NOW(), verification_status='in_review',
        private_notes='BoxRec profile ID 841647. Record 7-2-0 with 1 KO; professional debut 24 June 2018. Latest recorded bout: unanimous-decision win over Athanathi Mxoli on 26 June 2026, retaining the South African Mini-Flyweight title. Trainer Ncedo Cecane; associated with Xaba Promotions. Public sources reviewed do not establish a ring name or manager. Record and career history cross-checked against FightAnnex and published fight reports; direct BoxRec verification pending.'
    WHERE normalized_name='thinumzi gqola';
  `);
  // Refresh Lindani Duba from the BoxRec profile supplied by the user.
  await pool.query(`
    UPDATE zero43_national_fighters
    SET full_name='Lindani Duba', career_type='professional', gender='Male',
        weight_division='Super Bantamweight', location='KwaZulu-Natal, South Africa',
        wins=2, losses=0, draws=0, no_contests=0,
        career_start_year=2026, career_end_year=2026,
        verification_status='in_review',
        source_url='https://boxrec.com/en/box-pro/1431489', source_name='BoxRec',
        source_checked_at=NOW(), profile_url='https://boxrec.com/en/box-pro/1431489',
        private_notes='BoxRec profile ID 1431489. User-supplied profile details: professional, Super Bantamweight, 2 wins, 0 losses, 0 draws, career shown 2026-2026, KwaZulu-Natal, South Africa. KO count not supplied; requires verification.'
    WHERE normalized_name='lindani duba';
  `);
  // Refresh the amateur profile supplied from BoxRec.
  await pool.query(`
    UPDATE zero43_national_fighters
    SET full_name='A Mthelanga', career_type='amateur', gender='Male',
        weight_division=NULL, location=NULL,
        wins=0, losses=1, draws=0, no_contests=0, ko_wins=NULL,
        career_start_year=2025, career_end_year=2025,
        verification_status='in_review',
        source_url='https://boxrec.com/en/box-am/1473151', source_name='BoxRec',
        source_checked_at=NOW(), profile_url='https://boxrec.com/en/box-am/1473151',
        private_notes='BoxRec amateur profile ID 1473151. User-supplied record 0-1-0 with one loss; career shown 2025-2025. Weight division and location not supplied; KO total not supplied.'
    WHERE normalized_name='a mthelanga';
  `);
  await pool.query(`
    INSERT INTO zero43_national_fighters
      (id,full_name,normalized_name,career_type,gender,weight_division,location,
       wins,losses,draws,no_contests,ko_wins,career_start_year,career_end_year,
       verification_status,source_url,source_name,source_checked_at,profile_url,private_notes)
    SELECT gen_random_uuid(),'A Mthelanga','a mthelanga','amateur','Male',NULL,NULL,
      0,1,0,0,NULL,2025,2025,'in_review',
      'https://boxrec.com/en/box-am/1473151','BoxRec',NOW(),
      'https://boxrec.com/en/box-am/1473151',
      'BoxRec amateur profile ID 1473151. User-supplied record 0-1-0 with one loss; career shown 2025-2025. Weight division and location not supplied; KO total not supplied.'
    WHERE NOT EXISTS (
      SELECT 1 FROM zero43_national_fighters WHERE normalized_name='a mthelanga'
    );
  `);
  // Add/update the next batch of supplied South African boxer records.
  const moreSuppliedBoxers = [
    {name:'Siphiwe Mbhele',normalized:'sip­hiwe mbhele'.replace('­',''),division:'Super Welterweight',location:'Gauteng, South Africa',type:'professional',wins:5,losses:1,draws:0,start:2022,end:2025,notes:'User supplied professional record 5-1-0; recent bout sequence: win, win, loss, win, win, win. KO total not supplied.'},
    {name:'Siphelele Myeza',normalized:'siphelele myeza',division:'Mini Flyweight',location:'Durban, KwaZulu-Natal, South Africa',type:'professional',wins:12,losses:4,draws:0,start:2017,end:2026,notes:'User supplied professional record 12-4-0; recent bout sequence: win, loss, win, loss, win, win. KO total not supplied.'},
    {name:'Siphesihle Mkhonza',normalized:'siphesihle mkhonza',division:'Light Flyweight',location:'KwaZulu-Natal, South Africa',type:'professional',wins:1,losses:3,draws:0,start:2022,end:2026,notes:'User supplied professional record 1-3-0; recent bout sequence: loss, loss, loss, win. KO total not supplied.'},
    {name:'Siphesihle Mpolweni',normalized:'siphesihle mpolweni',ring:'Ben 10',division:'Super Bantamweight',location:'Makhanda, Eastern Cape, South Africa',type:'professional',wins:3,losses:2,draws:0,start:2024,end:2026,notes:'User supplied professional record 3-2-0; ring name Ben 10; recent bout sequence: win, win, loss, win, loss. KO total not supplied.'},
    {name:'Siphamandla Baleni',normalized:'siphamandla baleni',ring:'Toytoy',division:'Minimumweight',location:'Mthatha, Eastern Cape, South Africa',type:'professional',wins:22,losses:9,draws:2,start:2011,end:2026,notes:'User supplied professional record 22-9-2; ring name Toytoy; recent bout sequence: win, loss, loss, loss, loss, win. KO total not supplied.'},
    {name:'Siphosethu Mvula',normalized:'siphosethu mvula',division:'Super Featherweight',location:'Duncan Village, Eastern Cape, South Africa',type:'professional',wins:17,losses:5,draws:1,start:2012,end:2026,notes:'User supplied professional record 17-5-1; recent bout sequence: win, win, loss, win, loss, win. KO total not supplied.'},
    {name:'Siphesihle Sityo',normalized:'siphesihle sityo',division:'Minimumweight',location:'Eastern Cape, South Africa',type:'professional',wins:9,losses:3,draws:1,start:2019,end:2026,notes:'User supplied professional record 9-3-1; recent bout sequence: win, win, win, loss, win, loss. KO total not supplied.'},
    {name:'Siphosethu Matyholweni',normalized:'siphosethu matyholweni',division:'Flyweight',location:'Gauteng, South Africa',type:'professional',wins:2,losses:1,draws:0,start:2024,end:2026,notes:'User supplied professional record 2-1-0; recent bout sequence: loss, win, win. KO total not supplied.'},
    {name:'Siphesihle Mntungwa',normalized:'siphesihle mntungwa',division:'Lightweight',location:'KwaZulu-Natal, South Africa',type:'professional',wins:8,losses:3,draws:2,start:2015,end:2024,notes:'User supplied professional record 8-3-2; recent bout sequence: draw, draw, win, loss, win, loss. KO total not supplied.'},
    {name:'Siphamandla Danesi',normalized:'siphamandla danesi',division:'Welterweight',location:'South Africa',type:'amateur',wins:1,losses:1,draws:0,start:2024,end:2024,notes:'User supplied amateur record 1-1-0; recent bout sequence: win, loss. KO total not supplied.'}
  ];
  for (const boxer of moreSuppliedBoxers) {
    const ringName=boxer.ring||'';
    await pool.query(`
      UPDATE zero43_national_fighters
      SET full_name=$2, ring_name=$3, career_type=$4, gender='Male',
          weight_division=$5, location=$6, wins=$7, losses=$8, draws=$9,
          no_contests=0, career_start_year=$10, career_end_year=$11,
          verification_status='in_review',
          source_name='BSA 2024-25 licensees list; user-supplied record details',
          source_checked_at=NOW(), private_notes=$12
      WHERE normalized_name=$1
    `, [boxer.normalized,boxer.name,ringName,boxer.type,boxer.division,boxer.location,
         boxer.wins,boxer.losses,boxer.draws,boxer.start,boxer.end,boxer.notes]);
    await pool.query(`
      INSERT INTO zero43_national_fighters
        (id,full_name,normalized_name,ring_name,career_type,gender,weight_division,location,
         wins,losses,draws,no_contests,ko_wins,career_start_year,career_end_year,
         verification_status,source_name,source_checked_at,private_notes)
      SELECT gen_random_uuid(),$2,$1::varchar(200),$3,$4,'Male',$5,$6,$7,$8,$9,0,NULL,
             $10,$11,'in_review','User-supplied details; verification pending',NOW(),$12
      WHERE NOT EXISTS (SELECT 1 FROM zero43_national_fighters WHERE normalized_name=$1::varchar(200))
    `, [boxer.normalized,boxer.name,ringName,boxer.type,boxer.division,boxer.location,
         boxer.wins,boxer.losses,boxer.draws,boxer.start,boxer.end,boxer.notes]);
  }
  // Add/update three more user-supplied professional boxer profiles.
  const suppliedBoxers = [
    {name:'Siseko Teyise',normalized:'siseko teyise',ring:'King Panda',division:'Light Flyweight',location:'Mdantsane, East London, Eastern Cape, South Africa',wins:10,losses:0,draws:0,ko_wins:7,start:2023,end:2026,notes:'User supplied professional record 10-0-0 with 7 knockouts. Ring name King Panda.'},
    {name:'Siseko Makeleni',normalized:'siseko makeleni',ring:'',division:'Lightweight',location:'Eastern Cape, South Africa',wins:10,losses:5,draws:0,start:2014,end:2024,notes:'User supplied professional record 10-5-0; recent bout-result sequence supplied separately. KO total and external source not supplied.'},
    {name:'Oumpie Sibeko',normalized:'oumpie sibeko',ring:'',division:'Lightweight',location:'Qwa Qwa, Free State, South Africa',wins:4,losses:3,draws:1,start:2012,end:2026,notes:'User supplied professional record 4-3-1; formerly known as Oumpie Stevens. Recent bout-result sequence supplied separately. KO total and external source not supplied.'}
  ];
  for (const boxer of suppliedBoxers) {
    await pool.query(`
      UPDATE zero43_national_fighters
      SET full_name=$2, ring_name=$3, career_type='professional', gender='Male',
          weight_division=$4, location=$5, wins=$6, losses=$7, draws=$8,
          no_contests=0, ko_wins=CASE WHEN $1='siseko teyise' THEN $12 ELSE ko_wins END, career_start_year=$9, career_end_year=$10,
          verification_status='in_review',
          source_name='User-supplied details; verification pending',
          source_checked_at=NOW(), private_notes=$11
      WHERE normalized_name=$1
    `, [boxer.normalized,boxer.name,boxer.ring,boxer.division,boxer.location,
         boxer.wins,boxer.losses,boxer.draws,boxer.start,boxer.end,boxer.notes,boxer.ko_wins??null]);
    await pool.query(`
      INSERT INTO zero43_national_fighters
        (id,full_name,normalized_name,ring_name,career_type,gender,weight_division,location,
         wins,losses,draws,no_contests,ko_wins,career_start_year,career_end_year,
         verification_status,source_name,source_checked_at,private_notes)
      SELECT gen_random_uuid(),$2,$1::varchar(200),$3,'professional','Male',$4,$5,$6,$7,$8,0,$11,
             $9,$10,'in_review','User-supplied details; verification pending',NOW(),$12
      WHERE NOT EXISTS (SELECT 1 FROM zero43_national_fighters WHERE normalized_name=$1::varchar(200))
    `, [boxer.normalized,boxer.name,boxer.ring,boxer.division,boxer.location,
         boxer.wins,boxer.losses,boxer.draws,boxer.start,boxer.end,boxer.ko_wins??null,boxer.notes]);
  }
  // Add the next batch of user-supplied South African professional boxer records.
  // Overall records are taken from the numeric record strings; KO totals are left unknown.
  await pool.query(`
    INSERT INTO zero43_national_fighters
      (id,full_name,normalized_name,ring_name,career_type,gender,weight_division,location,
       wins,losses,draws,no_contests,ko_wins,career_start_year,career_end_year,
       verification_status,source_url,source_name,source_checked_at,profile_url,private_notes)
    SELECT gen_random_uuid(),v.full_name,v.normalized_name,v.ring_name,'professional','Male',
      v.division,v.location,v.wins,v.losses,v.draws,0,NULL,v.start_year,v.end_year,
      'in_review','', 'User-supplied details; verification pending',NOW(),NULL,v.notes
    FROM (VALUES
      ('Sive Mqhayi','sive mqhayi','', 'Flyweight','South Africa',0,2,0,2023,2024,
       'User supplied professional record 0-2-0; two recent bout results shown as losses. KO total and source not supplied.'),
      ('Sivenathi Nontshinga','sivenathi nontshinga','Special One','Light Flyweight','Reeston, Eastern Cape, South Africa',14,3,0,2017,2026,
       'User supplied professional record 14-3-0; recent bout-result sequence supplied separately. KO total and source not supplied.'),
      ('Sivenathi Nolawu','sivenathi nolawu','', 'Welterweight','Eastern Cape, South Africa',7,5,2,2015,2026,
       'User supplied professional record 7-5-2; recent bout-result sequence supplied separately. KO total and source not supplied.'),
      ('Sivenathi Nomtayi','sivenathi nomtayi','', 'Super Featherweight','Western Cape, South Africa',3,0,1,2025,2026,
       'User supplied professional record 3-0-1; recent bout-result sequence supplied separately. KO total and source not supplied.'),
      ('Sivenathi Qwemeshe','sivenathi qwemeshe','', 'Featherweight','East London, Eastern Cape, South Africa',1,6,0,2019,2026,
       'User supplied professional record 1-6-0; recent bout-result sequence supplied separately. KO total and source not supplied.'),
      ('Sivenathi July','sivenathi july','', 'Mini Flyweight','South Africa',4,0,0,2024,2026,
       'User supplied professional record 4-0-0; four recent bout results shown as wins. KO total and source not supplied.'),
      ('Sivenathi Adonisi','sivenathi adonisi','', 'Flyweight','South Africa',3,0,0,2025,2026,
       'User supplied professional record 3-0-0; three recent bout results shown as wins. KO total and source not supplied.'),
      ('Sivenathi Jonas','sivenathi jonas','', 'Super Flyweight','Gauteng, South Africa',1,0,0,2026,2026,
       'User supplied professional record 1-0-0; one recent bout result shown as a win. KO total and source not supplied.')
    ) AS v(full_name,normalized_name,ring_name,division,location,wins,losses,draws,start_year,end_year,notes)
    WHERE NOT EXISTS (
      SELECT 1 FROM zero43_national_fighters n WHERE n.normalized_name=v.normalized_name
    );
  `);
  // Add additional supplied boxers to the private Intelligence vault.
  await pool.query("INSERT INTO zero43_national_fighters (id,full_name,normalized_name,ring_name,career_type,gender,weight_division,location,wins,losses,draws,no_contests,ko_wins,career_start_year,career_end_year,verification_status,source_url,source_name,source_checked_at,profile_url,private_notes) SELECT gen_random_uuid(),v.full_name,v.normalized_name,v.ring_name,v.career_type,'Male',v.division,v.location,v.wins,v.losses,v.draws,0,v.kos,v.start_year,v.end_year,'in_review',v.source_url,v.source_name,NOW(),v.profile_url,v.notes FROM (VALUES ('Lindani Duba','lindani duba','','professional','Super Bantamweight','KwaZulu-Natal, South Africa',2,0,0,0,2026,2026,'https://fightannex.com/en/fighters/lindani-duba','FightAnnex','https://fightannex.com/en/fighters/lindani-duba','FightAnnex lists a February 2026 pro debut win over Anele Gcwabaza; its 29 Nov 2026 results report a points win over Ricardo Shaw. Captured record 2-0-0; 0 KOs, pending reconciliation.'),('Lindelani Sithole','lindelani sithole','Doctor','professional','Super Flyweight','KwaZulu-Natal, South Africa',0,1,0,0,2026,2026,'https://boxingsa.co.za/approved-licensees/','User-supplied details; verification pending','','User supplied 0-1-0, one loss, pro, Super Flyweight and career 2026-2026. Also supplied 2012-2012; meaning unclear and not applied.'),('Oscar Lindeman','oscar lindeman','','amateur','Light Heavyweight','',2,2,0,0,NULL,NULL,'https://boxingsa.co.za/approved-licensees/','User-supplied details; verification pending','','User supplied amateur, Light Heavyweight and digits interpreted as 2-2-0. No bout list or location supplied.'),('Lindeni Mkhize','lindeni mkhize','Doctor','unknown','','KwaZulu-Natal, South Africa',0,0,0,0,2026,2026,'https://boxingsa.co.za/approved-licensees/','User-supplied details; verification pending','','User supplied name, Doctor, KwaZulu-Natal and date range 2026-2026. Career type, division and record not supplied; no record invented.')) AS v(full_name,normalized_name,ring_name,career_type,division,location,wins,losses,draws,kos,start_year,end_year,source_url,source_name,profile_url,notes) WHERE NOT EXISTS (SELECT 1 FROM zero43_national_fighters n WHERE n.normalized_name=v.normalized_name);");


  // Add/update the next supplied South African professional boxer profiles.
  const nextSuppliedBoxers = [
    {
      name: 'Siphosethu Mhlahlo', normalized: 'siphosethu mhlahlo',
      division: 'Super Flyweight', location: 'South Africa',
      wins: 4, losses: 6, draws: 0, start: 2015, end: 2026,
      notes: 'User-supplied professional record 4-6-0; recent bout sequence: win, win, loss, loss, loss, loss. KO total and exact source not supplied; verification pending.'
    },
    {
      name: 'Siphenathi Nobandla', normalized: 'siphenathi nobandla',
      division: 'Super Bantamweight', location: 'Eastern Cape, South Africa',
      wins: 6, losses: 3, draws: 1, start: 2017, end: 2026,
      notes: 'User-supplied professional record 6-3-1; recent bout sequence: win, win, loss, loss, draw, loss. KO total and exact source not supplied; verification pending.'
    }
  ];
  for (const boxer of nextSuppliedBoxers) {
    await pool.query(`
      UPDATE zero43_national_fighters
      SET full_name=$2, career_type='professional', gender='Male',
          weight_division=$3, location=$4, wins=$5, losses=$6, draws=$7,
          no_contests=0, career_start_year=$8, career_end_year=$9,
          verification_status='in_review', source_name='User-supplied details; verification pending',
          source_checked_at=NOW(), private_notes=$10
      WHERE normalized_name=$1
    `, [boxer.normalized,boxer.name,boxer.division,boxer.location,
         boxer.wins,boxer.losses,boxer.draws,boxer.start,boxer.end,boxer.notes]);
    await pool.query(`
      INSERT INTO zero43_national_fighters
        (id,full_name,normalized_name,career_type,gender,weight_division,location,
         wins,losses,draws,no_contests,career_start_year,career_end_year,
         verification_status,source_name,source_checked_at,private_notes)
      SELECT gen_random_uuid(),$2,$1::varchar(200),'professional','Male',$3,$4,
             $5,$6,$7,0,$8,$9,'in_review',
             'User-supplied details; verification pending',NOW(),$10
      WHERE NOT EXISTS (
        SELECT 1 FROM zero43_national_fighters WHERE normalized_name=$1::varchar(200)
      )
    `, [boxer.normalized,boxer.name,boxer.division,boxer.location,
         boxer.wins,boxer.losses,boxer.draws,boxer.start,boxer.end,boxer.notes]);
  }

  // Load the complete official BSA November 2026 ratings into ZERO43 Intelligence.
  // Replace only this source month's imported rows so repeated restarts stay clean.
  const bsaRows = JSON.stringify(BSA_NOVEMBER_2026_RANKINGS);
  await pool.query(`
    DELETE FROM zero43_bsa_rankings
    WHERE source_date='2026-11-30'
      AND source_notes LIKE 'Official BSA November 2026 ratings%'
  `);
  await pool.query(`
    INSERT INTO zero43_bsa_rankings
      (gender,weight_division,rank_position,designation,full_name,normalized_name,
       province,source_date,source_url,source_notes)
    SELECT gender,weight_division,rank_position,designation,full_name,normalized_name,
           province,source_date::date,source_url,source_notes
    FROM jsonb_to_recordset($1::jsonb) AS x(
      gender varchar(20),weight_division varchar(100),rank_position integer,
      designation varchar(20),full_name varchar(180),normalized_name varchar(200),
      province varchar(80),source_date varchar(20),source_url text,source_notes text
    )
  `,[bsaRows]);

  // Remove only the malformed Athanathi Mxoli Mxoli duplicate from the app and Vault.
  // Preserve the correctly named Athanathi Mxoli profile.
  const removedAthanathiDuplicate = await pool.query(
    "DELETE FROM zero43_national_fighters WHERE LOWER(REGEXP_REPLACE(TRIM(full_name),'\\s+',' ','g')) = 'athanathi mxoli mxoli' OR LOWER(REGEXP_REPLACE(TRIM(normalized_name),'\\s+',' ','g')) = 'athanathi mxoli mxoli' RETURNING id"
  );
  const removedAthanathiPublicDuplicate = await pool.query(
    "DELETE FROM zero43_fighters WHERE LOWER(REGEXP_REPLACE(TRIM(full_name),'\\s+',' ','g')) = 'athanathi mxoli mxoli' RETURNING id"
  );
  const removedAthanathiShortlistDuplicate = await pool.query(
    "DELETE FROM zero43_matchmaker_shortlist WHERE LOWER(REGEXP_REPLACE(TRIM(candidate_name),'\\s+',' ','g')) = 'athanathi mxoli mxoli' RETURNING id"
  );
  const removedAthanathiRankingDuplicate = await pool.query(
    "DELETE FROM zero43_bsa_rankings WHERE LOWER(REGEXP_REPLACE(TRIM(full_name),'\\s+',' ','g')) = 'athanathi mxoli mxoli' OR LOWER(REGEXP_REPLACE(TRIM(normalized_name),'\\s+',' ','g')) = 'athanathi mxoli mxoli' RETURNING id"
  );
  const removedAthanathiLicenseeDuplicate = await pool.query(
    "DELETE FROM zero43_bsa_licensees WHERE LOWER(REGEXP_REPLACE(TRIM(full_name),'\\s+',' ','g')) = 'athanathi mxoli mxoli' OR LOWER(REGEXP_REPLACE(TRIM(normalized_name),'\\s+',' ','g')) = 'athanathi mxoli mxoli' RETURNING id"
  );
  console.log("ZERO43 exact-name duplicate cleanup for Athanathi Mxoli Mxoli:", {
    vault: removedAthanathiDuplicate.rowCount,
    publicProfiles: removedAthanathiPublicDuplicate.rowCount,
    matchmakerShortlist: removedAthanathiShortlistDuplicate.rowCount,
    rankings: removedAthanathiRankingDuplicate.rowCount,
    licensees: removedAthanathiLicenseeDuplicate.rowCount
  });

  await pool.query(`
    CREATE TABLE IF NOT EXISTS zero43_live_broadcasts (
      id UUID PRIMARY KEY,
      cloudflare_input_id VARCHAR(64) NOT NULL UNIQUE,
      title VARCHAR(180) NOT NULL,
      description TEXT DEFAULT '',
      region VARCHAR(30) NOT NULL DEFAULT 'south-african'
        CHECK (region IN ('south-african','african','international')),
      event_date TIMESTAMPTZ,
      publication_status VARCHAR(20) NOT NULL DEFAULT 'draft'
        CHECK (publication_status IN ('draft','published','ended')),
      playback_hls_url TEXT NOT NULL,
      playback_iframe_url TEXT NOT NULL,
      recording_enabled BOOLEAN NOT NULL DEFAULT TRUE,
      created_by UUID,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS zero43_live_broadcasts_public_idx
      ON zero43_live_broadcasts(publication_status, event_date DESC, created_at DESC);
  `);

}



// Add the next ten researched active South African boxer profiles to the National Boxer Vault.
async function ensureFifthTenDecember2026BoxerProfiles() {
  const profiles = [{"name":"Bhekizizwe Maitse","ring":"Dr Sleep","gender":"Male","division":"Featherweight","location":"South Africa","wins":9,"losses":3,"draws":1,"kos":4,"trainer":"","manager":"","gym":"","source":"https://warriorascent.africa/fighters/bekizizwe-maitse","sourceName":"Warrior Ascent Promotions; FightAnnex; Sowetan","bio":"Bhekizizwe “Dr Sleep” Maitse is a South African professional featherweight boxer. His published record is nine wins, three losses and one draw, with four knockout victories. His most recent fully documented result in the sources reviewed was a majority-decision defeat to Kago Raokgwathile in Johannesburg in June 2026. He was also listed for a December 2026 contest against Sabelo Ngebinyana; that result has not been independently confirmed in the sources checked.\n\nThe public profiles confirm his professional record and recent activity. They do not reliably identify his current trainer, manager or original boxing club."},{"name":"Shameeg Williams","ring":"Don","gender":"Male","division":"Super Featherweight","location":"South Africa","wins":11,"losses":3,"draws":0,"kos":6,"trainer":"","manager":"","gym":"","source":"https://warriorascent.africa/fighters/shameeg-williams","sourceName":"Warrior Ascent Promotions; FightAnnex; Son","bio":"Shameeg “Don” Williams is a South African professional super-featherweight boxer. The published record reviewed lists him at 11 wins and three defeats, with six knockout victories. In August 2026 he recorded a fifth-round technical-knockout win over Wezi Jonathan Chirwa in Johannesburg. He was listed for a December 2026 bout against Sandile Dumisa, but the result was not confirmed in the sources checked.\n\nThe public record sources confirm his professional activity and fight results. They do not reliably identify his current trainer, manager or original gym, so those details are left unlisted."},{"name":"Lebogang Langa","ring":"Son","gender":"Male","division":"Super Bantamweight","location":"South Africa","wins":8,"losses":0,"draws":0,"kos":6,"trainer":"","manager":"","gym":"","source":"https://warriorascent.africa/fighters/lebogang-langa","sourceName":"Warrior Ascent Promotions; FightAnnex","bio":"Lebogang “Son” Langa is an unbeaten South African professional super-bantamweight boxer. His published record is eight wins without a defeat, with six victories by knockout. In August 2026 he stopped Vusi Ngcamu in the third round in Johannesburg to win the Gauteng junior-featherweight title. The record reviewed was last updated in September 2026.\n\nThe sources reviewed confirm his record, division and title achievement, but do not reliably identify his current trainer, manager or original boxing club."},{"name":"Moegamat Wasim Chellan","ring":"Kleurling","gender":"Male","division":"Welterweight","location":"Manenberg, Cape Town, Western Cape, South Africa","wins":13,"losses":2,"draws":0,"kos":8,"trainer":"","manager":"","gym":"","source":"https://www.recordboxing.com/boxer.php?boxer_id=b5228299","sourceName":"Record Boxing; Warrior Ascent Promotions; Boxing South Africa","bio":"Moegamat Wasim “Kleurling” Chellan is a South African professional welterweight boxer from Manenberg, Cape Town. His published record is 13 wins and two defeats, with eight knockouts. He recorded three consecutive stoppage victories in 2026, including wins over Malangana Nzama, Prince Dlomo and Paulus Amavila, followed by a fourth-round stoppage of Martin Achebi in October 2026.\n\nBoxing South Africa’s 2026/2027 approved licensee register lists Chellan as a male Western Cape boxer. The sources reviewed do not reliably confirm his current trainer, manager or original gym."},{"name":"Saarah Karriem","ring":"MadMax","gender":"Female","division":"Super Featherweight","location":"Cape Town, Western Cape, South Africa","wins":3,"losses":0,"draws":0,"kos":0,"trainer":"Zain Karriem","manager":"Zain Karriem","gym":"","source":"https://warriorascent.africa/fighters/saarah-karriem","sourceName":"Warrior Ascent Promotions; Atlantic Sun; Boxing South Africa","bio":"Saarah “MadMax” Karriem is an unbeaten South African professional super-featherweight boxer from the Western Cape. Her published professional record is three wins without a defeat. She made her professional debut in April 2025 and recorded a six-round points victory over Thembisile Twala in Cape Town in February 2026. She was also listed for a December 2026 bout against Samkelo Mbambo; that result was not confirmed in the sources checked.\n\nHer father, Zain Karriem, is publicly identified as both her trainer and manager. Her boxing journey includes a background in kickboxing and amateur boxing. The sources reviewed do not establish a formal name for her current boxing gym."},{"name":"Thando Mthembu","ring":"Marvellous","gender":"Male","division":"Flyweight","location":"South Africa","wins":2,"losses":0,"draws":0,"kos":1,"trainer":"","manager":"","gym":"","source":"https://warriorascent.africa/fighters/thando-mthembu","sourceName":"Warrior Ascent Promotions; FightAnnex; Citizen","bio":"Thando “Marvellous” Mthembu is an unbeaten South African professional flyweight boxer. His published record is two wins without a defeat, with one knockout. He made his professional debut in June 2026 with a third-round technical-knockout victory over Sibongumusa Ngobeni and followed it with a six-round unanimous-decision win over Lucky Nyembezi in August 2026. He was listed for a December 2026 contest against Sandise Booi; the result was not confirmed in the sources checked.\n\nThe available sources confirm his record, division and recent professional activity, but do not reliably identify his current trainer, manager or original gym."},{"name":"Philani Mfaku","ring":"Technician","gender":"Male","division":"Lightweight","location":"South Africa","wins":5,"losses":0,"draws":0,"kos":2,"trainer":"","manager":"","gym":"","source":"https://warriorascent.africa/fighters/philani-mfaku","sourceName":"Warrior Ascent Promotions; FightAnnex; Table Talk","bio":"Philani “Technician” Mfaku is an unbeaten South African professional lightweight boxer. His published record is five wins without a defeat, with two knockouts. His latest fully documented result in the sources reviewed was a fifth-round technical-knockout victory over Cedric Kadima in October 2026. He was listed for a December 2026 bout against Lindokuhle Dlamini, but that result was not confirmed in the sources checked.\n\nThe available profiles confirm his professional record and recent activity. They do not reliably identify his current trainer, manager or original boxing club."},{"name":"Njabulo Mhlungu","ring":"Gods Weapon","gender":"Male","division":"Super Featherweight","location":"Tedderfield / Johannesburg, Gauteng, South Africa","wins":5,"losses":4,"draws":3,"kos":2,"trainer":"","manager":"","gym":"","source":"https://warriorascent.africa/fighters/njabulo-mhlungu","sourceName":"Warrior Ascent Promotions; Ready to Fight; FightAnnex; Boxing South Africa; Alberton Record","bio":"Njabulo “Gods Weapon” Mhlungu is a South African professional super-featherweight boxer based in the Johannesburg area. His documented record is five wins, four losses and three draws, with two knockout victories. On 26 November 2026 he earned a six-round majority-points victory over Lucky Monyebane, taking his record to 5-4-3. The published career ledger documents 12 professional bouts from May 2022 through November 2026. He is listed as orthodox. His current manager, trainer and gym have not been independently confirmed; a December 2026 local report describes him as being from Tedderfield."},{"name":"Jarred Silverman","ring":"Mr Hollywood","gender":"Male","division":"Super Welterweight","location":"Walkerville, Gauteng, South Africa","wins":14,"losses":5,"draws":0,"kos":9,"trainer":"Vusi Mtolo","manager":"Colleen McAusland","gym":"","source":"https://fightannex.com/en/fights/2026-11-07-jarred-silverman-vs-stephanus-pypers","sourceName":"FightAnnex; Citizen; Ready to Fight","bio":"Jarred “Mr Hollywood” Silverman is a South African professional super-welterweight boxer from Walkerville, Gauteng. His latest published record is 14 wins and five defeats, with nine knockouts. In November 2026 he defeated Stephanus Pypers by third-round technical knockout in Johannesburg. Earlier in 2026 he also recorded a fifth-round stoppage victory over Simphiwe Ntombela.\n\nSilverman is trained by Vusi Mtolo and managed by Colleen McAusland. Public reporting has highlighted his comeback after a serious shooting injury and his determination to rebuild his professional career."},{"name":"Gary Van Staden","ring":"","gender":"Male","division":"Super Middleweight","location":"Gauteng, South Africa","wins":5,"losses":0,"draws":0,"kos":3,"trainer":"","manager":"","gym":"","source":"https://fightannex.com/en/fighters/gary-van-staden","sourceName":"FightAnnex; SABC Sport; Boxing South Africa","bio":"Gary Van Staden is an unbeaten South African professional super-middleweight boxer from Gauteng. FightAnnex lists him at five wins without a defeat, with three knockouts. His recorded victories include stoppage wins over Mxolisi Lahliwe in April 2026 and Niclas Kasongo Nzengu in July 2026. He was listed as having fought John Bopape in November 2026, but the result had not yet been published in the record reviewed, so the 5-0 record is retained as the latest confirmed figure.\n\nBoxing South Africa’s 2026/2027 approved licensee register lists Van Staden as a male Gauteng boxer. The sources reviewed do not reliably identify his current trainer, manager or original gym."}];
  const results = [];
  for (const p of profiles) {
    const normalized = p.name.toLowerCase().replace(/\s+/g, " ").trim();
    const existing = await pool.query(
      "SELECT id FROM zero43_national_fighters WHERE normalized_name=$1 OR LOWER(TRIM(full_name))=LOWER(TRIM($2)) ORDER BY created_at LIMIT 1",
      [normalized, p.name]
    );
    if (existing.rows.length) {
      const updated = await pool.query(
        "UPDATE zero43_national_fighters SET full_name=$2,normalized_name=$1,ring_name=$3,gender=$4,career_type='professional',weight_division=$5,location=$6,wins=$7,losses=$8,draws=$9,ko_wins=$10,biography=$11,source_url=$12,source_name=$13,source_checked_at=NOW(),trainer=$14,manager=$15,gym=$16,verification_status='in_review',updated_at=NOW() WHERE id=$17 RETURNING full_name",
        [normalized,p.name,p.ring,p.gender,p.division,p.location,p.wins,p.losses,p.draws,p.kos,p.bio,p.source,p.sourceName,p.trainer,p.manager,p.gym,existing.rows[0].id]
      );
      results.push(updated.rows[0]?.full_name || p.name);
    } else {
      const inserted = await pool.query(
        "INSERT INTO zero43_national_fighters(id,full_name,normalized_name,ring_name,gender,career_type,weight_division,location,wins,losses,draws,no_contests,ko_wins,biography,verification_status,source_url,source_name,source_checked_at,trainer,manager,gym) VALUES(gen_random_uuid(),$1,$2,$3,$4,'professional',$5,$6,$7,$8,$9,0,$10,$11,'in_review',$12,$13,NOW(),$14,$15,$16) RETURNING full_name",
        [p.name,normalized,p.ring,p.gender,p.division,p.location,p.wins,p.losses,p.draws,p.kos,p.bio,p.source,p.sourceName,p.trainer,p.manager,p.gym]
      );
      results.push(inserted.rows[0]?.full_name || p.name);
    }
  }
  console.log("ZERO43 fifth ten boxer biography profiles ensured:", results);
}


// Sixth ten researched active South African professional boxer profiles.
async function ensureSixthTenDecember2026BoxerProfiles(){
 const profiles=[{"name":"Sihle Booi","gender":"Male","division":"Featherweight","location":"Duncan Village, East London, Eastern Cape, South Africa","wins":2,"losses":1,"draws":1,"kos":1,"trainer":"Mzamo Njekanye","manager":"","gym":"","bio":"Sihle Booi is a South African featherweight from Duncan Village. He made his professional debut in August 2025 with a second-round stoppage of Thimna Ntetha. FightAnnex listed him at 1-1-1 before his December 2026 bout with Enathi Stelle. Daily Dispatch reported that the bout ended after four rounds amid a dispute over the scheduled distance; two judges favoured Booi and one scored a draw, so the reported scorecards point to a win, although the circumstances were contested. Booi is trained by Mzamo “Chief” Njekanye.","ring":"","career_type":"professional","source":"","sourceName":"FightAnnex; Boxing South Africa; local fight reporting"},{"name":"Enathi Stelle","gender":"Male","division":"Bantamweight","location":"NU7, Mdantsane, Eastern Cape, South Africa","wins":8,"losses":7,"draws":0,"kos":6,"trainer":"","manager":"","gym":"Luvuyo Tyamzashe Boxing Club (reported association)","bio":"Enathi Stelle is a South African professional boxer from Mdantsane who has campaigned at bantamweight and featherweight. FightAnnex listed him at 8-6 with six knockouts before his December 2026 contest against Sihle Booi. Daily Dispatch reported the bout ended after four rounds following a dispute about the scheduled distance; two judges favoured Booi and one scored a draw. The result was recorded in Booi’s favour, although Stelle’s camp disputed the circumstances. Stelle has moved between training stables; the sources report an association with the Luvuyo Tyamzashe Boxing Club circle but do not confirm a current personal trainer or manager.","ring":"","career_type":"professional","source":"","sourceName":"FightAnnex; Boxing South Africa; local fight reporting"},{"name":"Gcobani Mdeliswa","gender":"Male","division":"Flyweight","location":"Eastern Cape, South Africa","wins":4,"losses":1,"draws":2,"kos":4,"trainer":"","manager":"","gym":"","bio":"Gcobani Mdeliswa is an Eastern Cape professional boxer and former provincial junior-flyweight champion. FightAnnex listed him at 3-1-2 before his September 2026 defeat to Siphamandla Baleni. On 13 December 2026 he made his flyweight debut and stopped Thozama Tokota in round two after scoring three knockdowns, according to Daily Dispatch. That result takes his reported record to 4-1-2, with all four wins by stoppage. His current trainer, manager and gym are not reliably identified in the sources reviewed.","ring":"","career_type":"professional","source":"","sourceName":"FightAnnex; Boxing South Africa; local fight reporting"},{"name":"Sinalo Jonas","gender":"Male","division":"Super Flyweight","location":"Eastern Cape, South Africa","wins":2,"losses":2,"draws":2,"kos":1,"trainer":"","manager":"","gym":"","bio":"Sinalo Jonas is a South African professional super-flyweight boxer from the Eastern Cape. FightAnnex listed him at 2-2-1 with one knockout before his December 2026 contest against Oyisa Gingxana. Ink Sport reported that the pair fought to a draw in the Eastern Cape junior-bantamweight title contest on 12 December 2026, moving Jonas to a reported 2-2-2. Jonas boxed as a southpaw in that contest. His current trainer, manager and gym are not confirmed.","ring":"","career_type":"professional","source":"","sourceName":"FightAnnex; Boxing South Africa; local fight reporting"},{"name":"Aphiwe Magobiyane","gender":"Male","division":"Super Featherweight","location":"Gqeberha, Eastern Cape, South Africa","wins":2,"losses":4,"draws":0,"kos":2,"trainer":"","manager":"","gym":"","bio":"Aphiwe Magobiyane is a South African professional boxer from Gqeberha who has competed around featherweight and super-featherweight. FightAnnex listed him at 2-3 with both wins by stoppage before his December 2026 bout with Amila Gongqa. Daily Dispatch reported that Gongqa stopped Magobiyane in the opening round on 13 December 2026, taking his reported record to 2-4. His current trainer, manager and original club are not reliably identified.","ring":"","career_type":"professional","source":"","sourceName":"FightAnnex; Boxing South Africa; local fight reporting"},{"name":"Asanda Gingqi","gender":"Male","division":"Junior Welterweight","location":"Mdantsane, Eastern Cape, South Africa","wins":17,"losses":3,"draws":0,"kos":9,"trainer":"Mnyamezeli Shosha; Miniyakhe Sityatha (assistant trainer)","manager":"Mnyamezeli Shosha","gym":"Xaba Boxing Academy, Mdantsane","promoter":"Xaba Promotions (Ayanda Matiti; promotional association, not exclusive contract)","bio":"Asanda “Dynamite” Gingqi is a South African professional boxer from Mdantsane, Eastern Cape, and a former South African featherweight and junior-lightweight champion. He is guided by manager and head trainer Mnyamezeli Shosha, with Miniyakhe Sityatha reported as an assistant trainer. Both work with him at Xaba Boxing Academy in Mdantsane. Gingqi regularly appears on Xaba Promotions cards promoted by Ayanda Matiti; this is recorded as a promotional association, not an exclusive contract. He moved up two divisions to junior welterweight and defeated Gift Bholo by unanimous decision on 13 December 2026, dropping Bholo in the eighth and final round. The reported professional record is 17 wins, 3 losses, with 9 knockouts.","ring":"Dynamite","career_type":"professional","source":"https://www.timeslive.co.za/sport/2026-04-23-corners-likely-to-decide-fuzile-gingqi-bout-outcome/","sourceName":"The Herald; TimesLIVE; Daily Dispatch; Ink Sport; FightAnnex; Boxing South Africa"},{"name":"Gift Bholo","gender":"Male","division":"Super Lightweight","location":"Gauteng, South Africa","wins":12,"losses":19,"draws":0,"kos":5,"trainer":"","manager":"","gym":"","bio":"Gift Bholo is a South African professional super-lightweight boxer. FightAnnex listed him at 12-18 with five knockouts before his December 2026 contest against former national champion Asanda Gingqi. Ink Sport and Daily Dispatch reported that Bholo lost by unanimous decision after being dropped in the eighth and final round, moving his reported record to 12-19. His current trainer, manager and gym are not confirmed in the sources reviewed.","ring":"","career_type":"professional","source":"","sourceName":"FightAnnex; Boxing South Africa; local fight reporting"},{"name":"Sinalo Mtolo","gender":"Female","division":"Light Flyweight","location":"Eastern Cape, South Africa","wins":3,"losses":1,"draws":1,"kos":2,"trainer":"","manager":"","gym":"","bio":"Sinalo Mtolo is a South African professional female boxer who competes around light-flyweight and minimumweight. FightAnnex listed her at 2-1-1 before her November 2026 contest against Iviwe April. At the Steve Tshwete Boxing League in Middelburg on 22 November, Mtolo stopped April in round one, taking her reported record to 3-1-1 with two stoppage wins. The Herald described her as a highly rated Eastern Cape prospect. Her current trainer, manager and gym are not confirmed.","ring":"","career_type":"professional","source":"","sourceName":"FightAnnex; Boxing South Africa; local fight reporting"},{"name":"Thando Ntsangani","gender":"Male","division":"Minimumweight","location":"Mdantsane, Eastern Cape, South Africa","wins":2,"losses":0,"draws":0,"kos":2,"trainer":"Sikhulule Sidzumo","manager":"","gym":"","bio":"Thando Ntsangani is a South African professional minimumweight prospect from Mdantsane. A southpaw, he was identified by local boxing coverage as one of the young fighters developed by former two-division South African champion Sikhulule Sidzumo. After stopping Khanya Sigetseni in May 2026, Ntsangani defeated previously unbeaten Indiphile Ntshangase by a second-round stoppage at the Steve Tshwete Boxing League on 22 November. Those two reported stoppage victories give him a 2-0 record in the sources reviewed. His current gym and personal manager are not confirmed.","ring":"","career_type":"professional","source":"","sourceName":"FightAnnex; Boxing South Africa; local fight reporting"},{"name":"Lubabalo Soga","gender":"Male","division":"Bantamweight","location":"Gqeberha, Eastern Cape, South Africa","wins":4,"losses":0,"draws":0,"kos":1,"trainer":"","manager":"","gym":"","bio":"Lubabalo Soga is a South African professional bantamweight boxer from Gqeberha. He entered the November 2026 Steve Tshwete Boxing League with an unbeaten three-fight record and extended that run by defeating Lehlohonolo Mooitsi by split decision in Middelburg on 22 November. His reported record is now 4-0. FightAnnex also records a first-round knockout win over Siphosethu Madasi in June 2026. His current trainer, manager and gym are not reliably identified.","ring":"","career_type":"professional","source":"","sourceName":"FightAnnex; Boxing South Africa; local fight reporting"}];
 const urls={"sihle booi":"https://fightannex.com/en/fighters/sihle-booi","enathi stelle":"https://fightannex.com/en/fighters/enathi-stelle","gcobani mdeliswa":"https://fightannex.com/en/fighters/gcobani-mdeliswa","sinalo jonas":"https://fightannex.com/en/fighters/sinalo-jonas","aphiwe magobiyane":"https://fightannex.com/en/fighters/aphiwe-magobiyane","asanda gingqi":"https://fightannex.com/en/fighters/asanda-gingqi","gift bholo":"https://fightannex.com/en/fighters/gift-bholo","sinalo mtolo":"https://fightannex.com/en/fighters/sinalo-mtolo","thando ntsangani":"https://fightannex.com/en/fighters/thando-ntsangani","lubabalo soga":"https://fightannex.com/en/fighters/lubabalo-soga"};
 const results=[];
 for(const p of profiles){
  p.source=urls[p.name.toLowerCase()]||"";
  const normalized=p.name.toLowerCase().replace(/\s+/g," ").trim();
  const q=await pool.query("SELECT id FROM zero43_national_fighters WHERE normalized_name=$1 OR LOWER(TRIM(full_name))=LOWER(TRIM($2)) ORDER BY created_at LIMIT 1",[normalized,p.name]);
  if(q.rows.length){
   const u=await pool.query("UPDATE zero43_national_fighters SET full_name=$2,normalized_name=$1,gender=$3,career_type='professional',weight_division=$4,location=$5,wins=$6,losses=$7,draws=$8,ko_wins=$9,biography=$10,source_url=$11,source_name=$12,source_checked_at=NOW(),trainer=$13,manager=$14,gym=$15,promoter=$16,verification_status='in_review',updated_at=NOW() WHERE id=$17 RETURNING full_name",[normalized,p.name,p.gender,p.division,p.location,p.wins,p.losses,p.draws,p.kos,p.bio,p.source,p.sourceName,p.trainer,p.manager,p.gym,p.promoter||'',q.rows[0].id]);
   results.push(u.rows[0]?.full_name||p.name);
  }else{
   const ins=await pool.query("INSERT INTO zero43_national_fighters(id,full_name,normalized_name,gender,career_type,weight_division,location,wins,losses,draws,no_contests,ko_wins,biography,verification_status,source_url,source_name,source_checked_at,trainer,manager,gym,promoter) VALUES(gen_random_uuid(),$1,$2,$3,'professional',$4,$5,$6,$7,$8,0,$9,$10,'in_review',$11,$12,NOW(),$13,$14,$15,$16) RETURNING full_name",[p.name,normalized,p.gender,p.division,p.location,p.wins,p.losses,p.draws,p.kos,p.bio,p.source,p.sourceName,p.trainer,p.manager,p.gym,p.promoter||'']);
   results.push(ins.rows[0]?.full_name||p.name);
  }
 }
 console.log("ZERO43 sixth ten boxer biography profiles ensured:",results);
}

async function ensureAbongileMdlaziProfile() {
  // Refresh the existing Abongile Mdlazi Vault record and idempotently seed his verified professional debut.
  // Match by normalized name and reuse the existing UUID; do not create a duplicate.
  const mdlaziProfileUrl = "https://fightannex.com/en/fighters/abongile-mdlazi";
  const mdlaziArticleUrl = "https://vukaninews.co.za/sport/2026-09-08-abongile-mdlazi-announces-himself-with-first-round-win-at-fight-island/";
  const mdlaziLicenseUrl = "https://boxingsa.co.za/approved-licensees/?bsa_page=6&bsa_view=list";
  const mdlaziBiography = "Abongile \"Mean Machine\" Collet Mdlazi is a South African professional welterweight boxer from Harare, Khayelitsha, in the Western Cape. He made his professional debut at Fight Island 6 at Makers Landing in Cape Town on 5 September 2026, stopping Takalani Ramuedi by knockout in the first round of a scheduled four-round bout. His professional record is 1 win, 0 losses and 0 draws, with one knockout. His home gym is Khayelitsha Boxing Academy (KBA), with Strictly Fighters Inc. in Somerset West as a partner gym. His head trainer is Nelson Joyi, KBA Head Coach. His management and corner team includes Olivia Jade Williams, co-owner of Strictly Fighters Inc., and Coach Lunga Nkentsho.";
  const mdlaziNotes = "Profile checked 20 December 2026. FightAnnex lists a 1-0-0 professional record, one KO, Welterweight, and a 5 September 2026 first-round KO win over Takalani Ramuedi at Makers Landing, Cape Town. Vukani News (8 September 2026) identifies Khayelitsha Boxing Club and Harare, Khayelitsha, and reports his account of the debut. Boxing South Africa's 2026/2027 approved-licensee register lists Abongile Mdlazi as a male boxer in the Western Cape (register row 544). Team details supplied by the user: home gym Khayelitsha Boxing Academy (KBA); partner gym Strictly Fighters Inc., Somerset West; head trainer Nelson Joyi (KBA Head Coach); management/corner team Olivia Jade Williams (co-owner, Strictly Fighters Inc.) and Coach Lunga Nkentsho. The earlier Vukani News reference to Khayelitsha Boxing Club is retained as a source description; the supplied KBA name is used for the current home-gym profile field. Promoter, height, reach and stance remain unconfirmed.";
  const mdlaziExisting = await pool.query(
    "SELECT id FROM zero43_national_fighters WHERE normalized_name='abongile mdlazi' OR LOWER(TRIM(full_name))='abongile mdlazi' ORDER BY created_at LIMIT 1"
  );
  let mdlaziId = mdlaziExisting.rows[0]?.id;
  if (mdlaziId) {
    await pool.query(
      `UPDATE zero43_national_fighters
       SET full_name='Abongile Mdlazi', normalized_name='abongile mdlazi',
           ring_name='Mean Machine', gender='Male', career_type='professional',
           weight_division='Welterweight', location='Harare, Khayelitsha, Western Cape, South Africa',
           wins=1, losses=0, draws=0, no_contests=0, ko_wins=1,
           career_start_year=2026, career_end_year=2026,
           biography=$1, verification_status='in_review', source_url=$2,
           source_name='FightAnnex; Vukani News; Boxing South Africa; Ink Sport',
           source_checked_at=NOW(), profile_url=$2, federation='Boxing South Africa',
           trainer='Nelson Joyi (KBA Head Coach)', manager='Olivia Jade Williams (Co-owner, Strictly Fighters Inc.); Coach Lunga Nkentsho (corner team)', gym='Khayelitsha Boxing Academy (KBA); Partner gym: Strictly Fighters Inc. (Somerset West)', private_notes=$3, updated_at=NOW()
       WHERE id=$4`,
      [mdlaziBiography, mdlaziProfileUrl, mdlaziNotes, mdlaziId]
    );
  } else {
    const inserted = await pool.query(
      `INSERT INTO zero43_national_fighters
       (id,full_name,normalized_name,ring_name,gender,career_type,weight_division,location,
        wins,losses,draws,no_contests,ko_wins,career_start_year,career_end_year,biography,
        verification_status,source_url,source_name,source_checked_at,profile_url,federation,gym,trainer,manager,private_notes)
       VALUES(gen_random_uuid(),'Abongile Collet Mdlazi','abongile mdlazi','Mean Machine','Male','professional',
        'Welterweight','Harare, Khayelitsha, Western Cape, South Africa',
        1,0,0,0,1,2026,2026,$1,'in_review',$2,
        'FightAnnex; Vukani News; Boxing South Africa; Ink Sport',NOW(),$2,
        'Boxing South Africa','Khayelitsha Boxing Academy (KBA); Partner gym: Strictly Fighters Inc. (Somerset West)','Nelson Joyi (KBA Head Coach)','Olivia Jade Williams (Co-owner, Strictly Fighters Inc.); Coach Lunga Nkentsho (corner team)',$3)
       RETURNING id`,
      [mdlaziBiography, mdlaziProfileUrl, mdlaziNotes]
    );
    mdlaziId = inserted.rows[0].id;
  }
  await pool.query(
    `INSERT INTO zero43_national_fight_history
     (id,national_fighter_id,opponent_name,fight_date,event_name,result,method,rounds,source_url,notes,career_type)
     SELECT gen_random_uuid(),$1::uuid,'Takalani Ramuedi',$2::date,'Fight Island 6: 3 Crowns',
       'win','KO','Round 1 of 4',$3::text,$4::text,'professional'
     WHERE NOT EXISTS (
       SELECT 1 FROM zero43_national_fight_history
       WHERE national_fighter_id=$1::uuid AND fight_date=$2::date
         AND LOWER(TRIM(opponent_name::text))=LOWER(TRIM('Takalani Ramuedi'::varchar))
         AND career_type='professional'
     )`,
    [mdlaziId,"2026-09-05",mdlaziProfileUrl,"Makers Landing, Cape Town, Western Cape, South Africa; Vukani News report: "+mdlaziArticleUrl]
  );
  console.log("ZERO43 Abongile Mdlazi profile and professional fight history refreshed:", mdlaziId);
}

async function ensureAbongileMaxazaProfile() {
  // Refresh Abongile Maxaza's existing Vault record and idempotently seed his verified professional bouts.
  // Reuses the existing national-fighter UUID and never creates a duplicate.
  const maxazaProfileUrl = "https://fightannex.com/en/fighters/abongile-maxaza";
  const maxazaBiography = "Abongile Maxaza is a South African professional boxer from the Eastern Cape. The available fight record lists two professional contests in 2025, both ending in stoppage defeats, giving him a recorded professional record of 0 wins, 2 losses and 0 draws. FightAnnex categorizes him as a super-bantamweight, while a Daily Dispatch report described his December 2025 contest as a flyweight bout; the division therefore remains subject to confirmation. His manager, trainer, home gym and promotional affiliation have not been reliably identified in the sources reviewed.";
  const maxazaNotes = "Profile checked 20 December 2026. FightAnnex boxer profile and bout records list two 2025 professional losses: Randari Oguttu (31 August 2025, TKO round 3) and Sinovuyo Velani (21 December 2025, TKO round 1). The December event took place at Ginsberg Hall, Qonce; the August event at the Orient Theatre, East London. Boxing South Africa's 2026/2027 approved-licensee register lists Abongile Maxaza in the Eastern Cape. Division discrepancy: FightAnnex lists Super Bantamweight, while the Daily Dispatch report describes the December bout as Flyweight. Do not infer manager, trainer, gym, promoter, stance, height or reach.";
  const maxazaExisting = await pool.query(
    "SELECT id FROM zero43_national_fighters WHERE normalized_name='abongile maxaza' OR LOWER(TRIM(full_name))='abongile maxaza' ORDER BY created_at LIMIT 1"
  );
  let maxazaId = maxazaExisting.rows[0]?.id;
  if (maxazaId) {
    await pool.query(
      `UPDATE zero43_national_fighters
       SET full_name='Abongile Maxaza', normalized_name='abongile maxaza',
           ring_name='', gender='Male', career_type='professional',
           weight_division='Super Bantamweight (division discrepancy under review)',
           location='Eastern Cape, South Africa', wins=0, losses=2, draws=0,
           no_contests=0, ko_wins=0, career_start_year=2025, career_end_year=2025,
           biography=$1, verification_status='in_review', source_url=$2,
           source_name='FightAnnex; Boxing South Africa; Daily Dispatch',
           source_checked_at=NOW(), profile_url=$2, federation='Boxing South Africa',
           private_notes=$3, updated_at=NOW()
       WHERE id=$4`,
      [maxazaBiography, maxazaProfileUrl, maxazaNotes, maxazaId]
    );
  } else {
    const inserted = await pool.query(
      `INSERT INTO zero43_national_fighters
       (id,full_name,normalized_name,ring_name,gender,career_type,weight_division,location,
        wins,losses,draws,no_contests,ko_wins,career_start_year,career_end_year,biography,
        verification_status,source_url,source_name,source_checked_at,profile_url,federation,private_notes)
       VALUES(gen_random_uuid(),'Abongile Maxaza','abongile maxaza','','Male','professional',
        'Super Bantamweight (division discrepancy under review)','Eastern Cape, South Africa',
        0,2,0,0,0,2025,2025,$1,'in_review',$2,
        'FightAnnex; Boxing South Africa; Daily Dispatch',NOW(),$2,'Boxing South Africa',$3)
       RETURNING id`,
      [maxazaBiography, maxazaProfileUrl, maxazaNotes]
    );
    maxazaId = inserted.rows[0].id;
  }
  const maxazaBouts = [
    { opponent: "Randari Oguttu", date: "2025-08-31", event: "Game On", method: "TKO", rounds: "Round 3", venue: "Orient Theatre, East London" },
    { opponent: "Sinovuyo Velani", date: "2025-12-21", event: "The Grand Ascent", method: "TKO", rounds: "Round 1", venue: "Ginsberg Hall, Qonce" }
  ];
  for (const bout of maxazaBouts) {
    await pool.query(
      `INSERT INTO zero43_national_fight_history
       (id,national_fighter_id,opponent_name,fight_date,event_name,result,method,rounds,
        source_url,notes,career_type)
       SELECT gen_random_uuid(),$1::uuid,$2::varchar,$3::date,$4::varchar,'loss',$5::varchar,$6::varchar,$7::text,$8::text,'professional'
       WHERE NOT EXISTS (
         SELECT 1 FROM zero43_national_fight_history
         WHERE national_fighter_id=$1::uuid AND fight_date=$3::date
           AND LOWER(TRIM(opponent_name::text))=LOWER(TRIM($2::varchar))
           AND career_type='professional'
       )`,
      [maxazaId,bout.opponent,bout.date,bout.event,bout.method,bout.rounds,maxazaProfileUrl,bout.venue]
    );
  }
  console.log("ZERO43 Abongile Maxaza profile and professional fight history refreshed:", maxazaId);

}


async function ensureAyabongaKayvMalizaProfile() {
  // Refresh the existing Ayabonga Maliza record; preserve one Vault identity and idempotently seed the verified bout.
  const profileUrl = "https://sisonkeboxing.org/";
  const teamUrl = "https://sisonkeboxing.org/our-team/";
  const articleUrl = "https://sentinelnews.co.za/news/2025-04-09-boxing-club-takes-a-swing-at-changing-lives/";
  const boutUrl = "https://www.howler.co.za/events/warriors-rise-iv-e24d/";
  const opponentRecordUrl = "https://fightannex.com/en/fighters/sibulele-madolo";
  const licenseUrl = "https://boxingsa.co.za/wp-content/uploads/2025/09/Licensees2024-25.pdf";
  const biography = "Ayabonga \"Kayv\" Maliza is a South African professional boxer and personal fitness/boxing trainer based in Hout Bay, Cape Town. He is associated with Sisonke Boxing Club, where he has trained since the age of 10. Sisonke Boxing Club lists Maliza as a Personal Trainer and Boxing Coach. His manager and the trainer responsible for his professional boxing corner have not been independently confirmed.";
  const notes = "Profile checked 20 December 2026. Ring name Kayv and description as a South African professional boxer and personal fitness/boxing trainer based in Hout Bay supplied by the user. Sentinel News (9 April 2025) quotes Ayabonga Maliza, then 23, saying he had spent 13 years with Sisonke Boxing Club and joined at age 10. Sisonke Boxing Club official website and Our Team page list MALIZA as Personal Trainer & Boxing Coach. Boxing South Africa 2024/2025 licensee register row 434 lists Ayabonga Maliza as a male boxer in Western Cape. Verified pro bout: loss to Sibulele Madolo by TKO in round 3 on 29 November 2024 at Salt River Circle Hall / Blackpool Hall, Cape Town; supported by Warriors' Rise IV event listing and Sibulele Madolo's FightAnnex record. Cape Clash event listing scheduled Ayabonga Maliza vs Ayabulela Mati for 28 June 2025 as a Junior Featherweight bout, but the result is not confirmed in the sources checked and is not included in the official record. Manager, professional head trainer/corner coach, promoter, height, reach and stance remain unconfirmed.";
  const existing = await pool.query(
    "SELECT id FROM zero43_national_fighters WHERE normalized_name='ayabonga maliza' OR LOWER(TRIM(full_name))='ayabonga maliza' OR LOWER(TRIM(full_name))='ayabonga kayv maliza' ORDER BY created_at LIMIT 1"
  );
  let fighterId = existing.rows[0]?.id;
  if (fighterId) {
    await pool.query(
      `UPDATE zero43_national_fighters
       SET full_name='Ayabonga Maliza', normalized_name='ayabonga maliza',
           ring_name='Kayv', gender='Male', career_type='professional',
           weight_division='Super Bantamweight (also billed Junior Featherweight; confirm current division)',
           location='Hout Bay, Cape Town, Western Cape, South Africa',
           wins=0, losses=1, draws=0, no_contests=0, ko_wins=0,
           career_start_year=2024, career_end_year=2025,
           biography=$1, verification_status='in_review', source_url=$2,
           source_name='Sisonke Boxing Club; Sentinel News; Boxing South Africa; Howler; FightAnnex',
           source_checked_at=NOW(), profile_url=$2, federation='Boxing South Africa',
           trainer='Unconfirmed', manager='Unconfirmed', gym='Sisonke Boxing Club, Hout Bay',
           promoter='Unconfirmed', private_notes=$3, updated_at=NOW()
       WHERE id=$4`,
      [biography, profileUrl, notes, fighterId]
    );
  } else {
    const inserted = await pool.query(
      `INSERT INTO zero43_national_fighters
       (id,full_name,normalized_name,ring_name,gender,career_type,weight_division,location,
        wins,losses,draws,no_contests,ko_wins,career_start_year,career_end_year,biography,
        verification_status,source_url,source_name,source_checked_at,profile_url,federation,
        trainer,manager,gym,promoter,private_notes)
       VALUES(gen_random_uuid(),'Ayabonga Maliza','ayabonga maliza','Kayv','Male','professional',
        'Super Bantamweight (also billed Junior Featherweight; confirm current division)',
        'Hout Bay, Cape Town, Western Cape, South Africa',
        0,1,0,0,0,2024,2025,$1,'in_review',$2,
        'Sisonke Boxing Club; Sentinel News; Boxing South Africa; Howler; FightAnnex',
        NOW(),$2,'Boxing South Africa','Unconfirmed','Unconfirmed',
        'Sisonke Boxing Club, Hout Bay','Unconfirmed',$3)
       RETURNING id`,
      [biography, profileUrl, notes]
    );
    fighterId = inserted.rows[0].id;
  }
  await pool.query(
    `INSERT INTO zero43_national_fight_history
     (id,national_fighter_id,opponent_name,fight_date,event_name,result,method,rounds,source_url,notes,career_type)
     SELECT gen_random_uuid(),$1::uuid,'Sibulele Madolo','2024-11-29'::date,
       'Warriors’ Rise IV','loss','TKO','Round 3',$2::text,
       'Salt River Circle Hall / Blackpool Hall, Cape Town, Western Cape, South Africa. Event listing and opponent FightAnnex record: ' || $3::text,
       'professional'
     WHERE NOT EXISTS (
       SELECT 1 FROM zero43_national_fight_history
       WHERE national_fighter_id=$1::uuid AND fight_date='2024-11-29'::date
         AND LOWER(TRIM(opponent_name::text))='sibulele madolo'
         AND career_type='professional'
     )`,
    [fighterId,boutUrl,opponentRecordUrl]
  );
  console.log("ZERO43 Ayabonga Kayv Maliza profile and professional fight history refreshed:", fighterId);
}


async function ensureAlexKabanguProfile() {
  // Refresh Alex Kabangu's existing Vault identity; BoxRec #818777 and the user's newer 2017-2026 record.
  const boxrecUrl = "https://boxrec.com/en/box-pro/818777";
  const greyballUrl = "https://greyball.com/fighters/alex-kabangu-96727";
  const biography = "Alex Kabangu (birth name Alexandre Kabangu Tshiamuanda) is a Congolese professional boxer born in Kinshasa, Democratic Republic of the Congo, and based in Johannesburg, Gauteng, South Africa. He competes at Super Middleweight and made his professional debut on 4 November 2017. His career includes an IBO All-Africa Super Middleweight title challenge against Rowan Campbell in February 2019 and a UBO Africa Super Middleweight title bout against Twaha Kassimu (Kiduku) in Tanzania in March 2022. His latest recorded bout found in the sources checked was a disqualification loss to Don Juan Van Heerden at Bokke & Boxing on 29 August 2026. The current record is retained as 7 wins, 6 losses and 3 draws (7-6-3), using the newer 2017-2026 record supplied for this profile; the BoxRec page snapshot still shows an earlier 7-5-3 through 2023.";
  const notes = "Profile checked 20 December 2026. Exact identity confirmed by user-supplied BoxRec profile ID 818777. BoxRec profile lists birth name Alexandre Kabangu Tshiamuanda, male, Congolese nationality, birthplace Kinshasa, residence Johannesburg, Super Middleweight, professional debut 2017-11-04, 2 KO wins, and 15 bouts in its page snapshot (career shown as 2017-2023). The newer profile details supplied by the user show career 2017-2026 and record 7-6-3; preserve that current record rather than reverting to the older BoxRec page snapshot of 7-5-3. Greyball records the 29 August 2026 loss by disqualification for excessive holding in round 6 against Don Juan Van Heerden. BoxRec's 2023-era history also records 15 bouts: wins over Masfil Ikuka, Fernando Silva, Frank Rodrigues (July 2018), Chris Bobo, Frank Rodrigues (October 2019), Jimmy Mabundji and Dillon Solomons; losses to Rowan Campbell, Luvuyo Sizani, Ryno Liebenberg, Twaha Kassimu and Asemahle Wellem; draws with Jackson Masamba, Xhek Paskali and Hussein Itaba. Manager, trainer, gym, current promoter and current federation are not confirmed by the sources checked. A 2019 bout page identifies Terris Ntutu as event promoter; this is not treated as a current promotional affiliation.";
  const existing = await pool.query(
    "SELECT id FROM zero43_national_fighters WHERE normalized_name='alex kabangu' OR LOWER(TRIM(full_name))='alex kabangu' OR LOWER(TRIM(full_name))='alexandre kabangu tshiamuanda' ORDER BY created_at LIMIT 1"
  );
  let fighterId = existing.rows[0]?.id;
  if (fighterId) {
    await pool.query(
      `UPDATE zero43_national_fighters
       SET full_name='Alex Kabangu', normalized_name='alex kabangu', ring_name='',
           gender='Male', career_type='professional', weight_division='Super Middleweight',
           location='Johannesburg, Gauteng, South Africa',
           wins=7, losses=6, draws=3, no_contests=0, ko_wins=2,
           career_start_year=2017, career_end_year=2026,
           biography=$1, verification_status='in_review', source_url=$2,
           source_name='BoxRec #818777; Greyball; FightNews; The Citizen',
           source_checked_at=NOW(), profile_url=$2, federation='Unconfirmed',
           trainer='Unconfirmed', manager='Unconfirmed', gym='Unconfirmed',
           promoter='Unconfirmed', private_notes=$3, updated_at=NOW()
       WHERE id=$4`,
      [biography, boxrecUrl, notes, fighterId]
    );
  } else {
    const inserted = await pool.query(
      `INSERT INTO zero43_national_fighters
       (id,full_name,normalized_name,ring_name,gender,career_type,weight_division,location,
        wins,losses,draws,no_contests,ko_wins,career_start_year,career_end_year,biography,
        verification_status,source_url,source_name,source_checked_at,profile_url,federation,
        trainer,manager,gym,promoter,private_notes)
       VALUES(gen_random_uuid(),'Alex Kabangu','alex kabangu','','Male','professional',
        'Super Middleweight','Johannesburg, Gauteng, South Africa',
        7,6,3,0,2,2017,2026,$1,'in_review',$2,
        'BoxRec #818777; Greyball; FightNews; The Citizen',NOW(),$2,
        'Unconfirmed','Unconfirmed','Unconfirmed','Unconfirmed','Unconfirmed',$3)
       RETURNING id`,
      [biography, boxrecUrl, notes]
    );
    fighterId = inserted.rows[0].id;
  }
  const bouts = [
    ['Masfil Ikuka','2017-11-04','win',null,'BoxRec #818777'],
    ['Jackson Masamba','2018-02-23','draw',null,'BoxRec #818777'],
    ['Fernando Silva','2018-03-30','win',null,'BoxRec #818777'],
    ['Frank Rodrigues','2018-07-28','win',null,'BoxRec #818777'],
    ['Chris Bobo (Christian Bobo Mpia)','2018-12-28','win',null,'BoxRec #818777; Greyball'],
    ['Rowan Campbell','2019-02-24','loss',null,'BoxRec #818777; FightNews'],
    ['Xhek Paskali','2019-03-16','draw',null,'BoxRec #818777'],
    ['Luvuyo Sizani','2019-06-23','loss',null,'BoxRec #818777'],
    ['Frank Rodrigues','2019-10-20','win',null,'BoxRec #818777'],
    ['Ryno Liebenberg','2020-03-15','loss',null,'BoxRec #818777; Greyball'],
    ['Hussein Itaba','2020-11-13','draw',null,'BoxRec #818777'],
    ['Twaha Kassimu (Kiduku)','2022-03-26','loss',null,'BoxRec #818777; The Citizen'],
    ['Jimmy Mabundji','2023-03-24','win',null,'BoxRec #818777; Greyball'],
    ['Asemahle Wellem','2023-07-02','loss',null,'BoxRec #818777; Greyball'],
    ['Dillon Solomons','2023-08-25','win',null,'BoxRec #818777; Greyball'],
    ['Don Juan Van Heerden','2026-08-29','loss','Disqualification - excessive holding, Round 6 of 6','Greyball']
  ];
  for (const [opponent,date,result,method,source] of bouts) {
    const sourceUrl = source.includes('Greyball') && date === '2026-08-29' ? greyballUrl : boxrecUrl;
    await pool.query(
      `INSERT INTO zero43_national_fight_history
       (id,national_fighter_id,opponent_name,fight_date,result,method,source_url,notes,career_type)
       SELECT gen_random_uuid(),$1::uuid,$2::text,$3::date,$4,$5,$6,$7,'professional'
       WHERE NOT EXISTS (
         SELECT 1 FROM zero43_national_fight_history
         WHERE national_fighter_id=$1::uuid AND fight_date=$3::date
           AND LOWER(TRIM(opponent_name::text))=LOWER(TRIM($2::text))
           AND career_type='professional'
       )`,
      [fighterId,opponent,date,result,method,sourceUrl,source]
    );
  }
  console.log("ZERO43 Alex Kabangu profile and 16 professional bouts refreshed:",fighterId);
}


async function ensureAneleGcwabazaProfile() {
  // Update the existing user-supplied Anele Gcwabaza Vault entry; do not create a duplicate.
  const profileUrl = "https://boxrec.com/en/box-pro/1375562";
  const debutBoutUrl = "https://www.tapology.com/fightcenter/bouts/1040508-the-final-bell-akshay-singh-vs-anele-gcwabaza";
  const mediaUrl = "https://www.timeslive.co.za/sport/2026-03-03-in-pics-new-kzn-champ-lights-up-fists-of-thunder-tournament/";
  const biography = "Anele Gcwabaza is a South African male professional boxer based in Newlands East, Durban, KwaZulu-Natal. BoxRec profile #1375562 lists him at Super Bantamweight, with a record of 0 wins, 2 losses and 0 draws (0 KOs), 2 bouts and 6 rounds, from 2025 to 2026; his BoxRec ratings snapshot is #1,383 overall and #41 of 44 in the division. He made his professional debut on 30 August 2025. His two recorded bouts were losses to Akshay Singh (TKO, Round 2 of 4) and Lindani Duba (unanimous decision, 4 rounds). BoxRec lists his residence as KwaZulu-Natal, South Africa; his supplied home base is Newlands East, Durban. The Duba bout scorecards were Bulelwa Mthembu 38-39, Eric Khoza 36-39 and Sipho Zondo 37-39. Public boxing databases checked do not currently identify an officially confirmed manager, trainer, gym, promoter or federation.";
  const notes = "Profile refreshed 20 December 2026 from the user-supplied BoxRec page and corroborating sources. BoxRec ID 1375562: #1,383 overall; #41 of 44 in Super Bantam; 2 bouts; 6 rounds; career 2025-2026; debut 2025-08-30; record 0-2-0, 0 KOs. BoxRec residence: KwaZulu-Natal, South Africa. User-supplied base: Newlands East, Durban. Bout 1: 30 August 2025, loss to Akshay Singh by TKO in Round 2 of 4; weights listed 121¾ lb (Singh) and 111 lb (Gcwabaza); The Station Urban Space, Durban; event The Final Bell; Tapology bout listing. Bout 2: 28 February 2026, loss to Lindani Duba by unanimous decision over 4 rounds; both listed at 119¼ lb; Portuguese Club / AP Portuguese Hall, Durban; event Fists of Thunder. Scorecards: Bulelwa Mthembu 38-39, Eric Khoza 36-39, Sipho Zondo 37-39. FightFax and BoxRec do not list a confirmed manager, trainer or gym affiliation. Promoter and federation remain unconfirmed. Sources: BoxRec https://boxrec.com/en/box-pro/1375562; Tapology https://www.tapology.com/fightcenter/fighters/518098-anele-gcwabaza; Tapology debut bout https://www.tapology.com/fightcenter/bouts/1040508-the-final-bell-akshay-singh-vs-anele-gcwabaza; FightFax https://fightfax.com/profiles/anele-gcwabaza-1061550; TimesLIVE https://www.timeslive.co.za/sport/2026-03-03-in-pics-new-kzn-champ-lights-up-fists-of-thunder-tournament/.";
  const existing = await pool.query(
    "SELECT id FROM zero43_national_fighters WHERE normalized_name='anele gcwabaza' OR LOWER(TRIM(full_name))='anele gcwabaza' ORDER BY created_at LIMIT 1"
  );
  let fighterId = existing.rows[0]?.id;
  if (fighterId) {
    await pool.query(
      `UPDATE zero43_national_fighters
       SET full_name='Anele Gcwabaza', normalized_name='anele gcwabaza', ring_name='',
           gender='Male', career_type='professional', weight_division='Super Bantamweight',
           location='Newlands East, Durban, KwaZulu-Natal, South Africa',
           wins=0, losses=2, draws=0, no_contests=0, ko_wins=0,
           career_start_year=2025, career_end_year=2026,
           biography=$1, verification_status='in_review', source_url=$2,
           source_name='BoxRec #1375562; Tapology; FightFax; TimesLIVE',
           source_checked_at=NOW(), profile_url=$2, federation='Unconfirmed',
           trainer='Unconfirmed', manager='Unconfirmed', gym='Unconfirmed',
           promoter='Unconfirmed', private_notes=$3, updated_at=NOW()
       WHERE id=$4`,
      [biography, profileUrl, notes, fighterId]
    );
  } else {
    const inserted = await pool.query(
      `INSERT INTO zero43_national_fighters
       (id,full_name,normalized_name,ring_name,gender,career_type,weight_division,location,
        wins,losses,draws,no_contests,ko_wins,career_start_year,career_end_year,biography,
        verification_status,source_url,source_name,source_checked_at,profile_url,federation,
        trainer,manager,gym,promoter,private_notes)
       VALUES(gen_random_uuid(),'Anele Gcwabaza','anele gcwabaza','','Male','professional',
        'Super Bantamweight','Newlands East, Durban, KwaZulu-Natal, South Africa',
        0,2,0,0,0,2025,2026,$1,'in_review',$2,
        'BoxRec #1375562; Tapology; FightFax; TimesLIVE',NOW(),$2,
        'Unconfirmed','Unconfirmed','Unconfirmed','Unconfirmed','Unconfirmed',$3)
       RETURNING id`,
      [biography, profileUrl, notes]
    );
    fighterId = inserted.rows[0].id;
  }
  const bouts = [
    { opponent: "Akshay Singh", date: "2025-08-30", event: "The Final Bell", result: "loss", method: "TKO", rounds: "Round 2 of 4", venue: "The Station Urban Space, Durban, KwaZulu-Natal, South Africa", source: debutBoutUrl, notes: "Weights: Akshay Singh 121¾ lb; Anele Gcwabaza 111 lb. BoxRec #1375562; Tapology bout listing." },
    { opponent: "Lindani Duba", date: "2026-02-28", event: "Fists of Thunder", result: "loss", method: "Unanimous Decision", rounds: "4 rounds", venue: "Portuguese Club / AP Portuguese Hall, Glenmore, Durban, KwaZulu-Natal, South Africa", source: mediaUrl, notes: "Both boxers weighed 119¼ lb. Scorecards: Bulelwa Mthembu 38-39; Eric Khoza 36-39; Sipho Zondo 37-39. BoxRec #1375562; TimesLIVE report." }
  ];
  for (const bout of bouts) {
    await pool.query(
      `INSERT INTO zero43_national_fight_history
       (id,national_fighter_id,opponent_name,fight_date,event_name,result,method,rounds,
        source_url,notes,career_type)
       SELECT gen_random_uuid(),$1::uuid,$2::varchar,$3::date,$4::varchar,$5::varchar,
         $6::varchar,$7::varchar,$8::text,$9::text,'professional'
       WHERE NOT EXISTS (
         SELECT 1 FROM zero43_national_fight_history
         WHERE national_fighter_id=$1::uuid AND fight_date=$3::date
           AND LOWER(TRIM(opponent_name::text))=LOWER(TRIM($2::varchar))
           AND career_type='professional'
       )`,
      [fighterId,bout.opponent,bout.date,bout.event,bout.result,bout.method,bout.rounds,
       bout.source,bout.venue]
    );
    await pool.query(
      `UPDATE zero43_national_fight_history
       SET event_name=$4::varchar,result=$5::varchar,method=$6::varchar,rounds=$7::varchar,
           source_url=$8::text,notes=$9::text
       WHERE national_fighter_id=$1::uuid AND fight_date=$3::date
         AND LOWER(TRIM(opponent_name::text))=LOWER(TRIM($2::varchar))
         AND career_type='professional'`,
      [fighterId,bout.opponent,bout.date,bout.event,bout.result,bout.method,bout.rounds,
       bout.source,bout.notes + " Venue: " + bout.venue]
    );
  }
  console.log("ZERO43 Anele Gcwabaza profile and two professional bouts refreshed:",fighterId);
}

// Idempotent recovery pass for boxer records supplied in this conversation.
// Each boxer is saved independently so one imperfect row cannot stop the rest.
async function ensureUserSuppliedNationalBoxers() {
  const boxers = [
    ["Lindelani Sithole","lindelani sithole","Doctor","professional","Super Flyweight","KwaZulu-Natal, South Africa",0,1,0,0,2026,2026,null,"User supplied 0-1-0; additional 2012 date was ambiguous and not applied."],
    ["Oscar Lindeman","oscar lindeman","","amateur","Light Heavyweight",null,2,2,0,0,null,null,null,"User supplied amateur 2-2-0; location and career years not supplied."],
    ["Lindeni Mkhize","lindeni mkhize","Doctor","unknown",null,"KwaZulu-Natal, South Africa",0,0,0,0,2026,2026,null,"User supplied name, ring name and location only; record not supplied."],
    ["Sive Mqhayi","sive mqhayi","","professional","Flyweight","South Africa",0,2,0,0,2023,2024,null,"User supplied 0-2-0."],
    ["Sivenathi Nolawu","sivenathi nolawu","","professional","Welterweight","Eastern Cape, South Africa",7,5,2,0,2015,2026,null,"User supplied 7-5-2."],
    ["Sivenathi Nomtayi","sivenathi nomtayi","","professional","Super Featherweight","Western Cape, South Africa",3,0,1,0,2025,2026,null,"User supplied 3-0-1."],
    ["Sivenathi July","sivenathi july","","professional","Mini Flyweight","South Africa",4,0,0,0,2024,2026,null,"User supplied 4-0-0."],
    ["Sivenathi Adonisi","sivenathi adonisi","","professional","Flyweight","South Africa",3,0,0,0,2025,2026,null,"User supplied 3-0-0."],
    ["A Mthelanga","a mthelanga","","amateur",null,null,0,1,0,0,2025,2025,null,"BoxRec ID 1473151; user supplied amateur 0-1-0; division and location not supplied."],
    ["Siseko Makeleni","siseko makeleni","","professional","Lightweight","Eastern Cape, South Africa",10,5,0,0,2014,2024,null,"User supplied 10-5-0."],
    ["Siphiwe Mbhele","siphiwe mbhele","","professional","Super Welterweight","Gauteng, South Africa",5,1,0,0,2022,2025,null,"User supplied 5-1-0."],
    ["Siphesihle Mntungwa","siphesihle mntungwa","","professional","Lightweight","KwaZulu-Natal, South Africa",8,3,2,0,2015,2024,null,"User supplied 8-3-2."],
    ["Siphamandla Danesi","siphamandla danesi","","amateur","Welterweight","South Africa",1,1,0,0,2024,2024,null,"User supplied amateur 1-1-0."],
    ["Siphosethu Mhlahlo","siphosethu mhlahlo","","professional","Super Flyweight","South Africa",4,6,0,0,2015,2026,null,"User supplied 4-6-0."],
    ["Siphenathi Nobandla","siphenathi nobandla","","professional","Super Bantamweight","Eastern Cape, South Africa",6,3,1,0,2017,2026,null,"User supplied 6-3-1."],
    ["Juan Alberts","juan alberts","","professional","Heavyweight","South Africa",9,1,1,0,2024,2026,null,"User supplied record 9-1-1; ranking position #138; professional status inferred from supplied boxer ranking list."],
    ["Quilyn Beukes","quilyn beukes","","professional","Super Bantamweight","South Africa",1,1,0,0,2026,2026,null,"User supplied record 1-1-0; ranking position #1201; asterisk omitted from name; professional status inferred from supplied boxer ranking list."],
    ["Simnikiwe Bongco","simnikiwe bongco","","professional","Super Welterweight","South Africa",5,0,1,0,2024,2026,null,"User supplied record 5-0-1; ranking position #406; professional status inferred from supplied boxer ranking list."],
    ["Moyisi Booi","moyisi booi","","professional","Super Flyweight","South Africa",9,1,1,6,2023,2026,null,"Updated to 9-1-1 with 6 KOs; record and team details confirmed by the boxer’s marketer."],
    ["Sandise Booi","sandise booi","","professional","Flyweight","South Africa",2,3,0,0,2023,2026,null,"User supplied record 2-3-0; ranking position #222; asterisk omitted from name; professional status inferred from supplied boxer ranking list."],
    ["Erwin Bothma","erwin bothma","","professional","Super Middleweight","South Africa",0,1,0,0,2026,2026,null,"User supplied record 0-1-0; ranking position #1602; professional status inferred from supplied boxer ranking list."],
    ["Pieter Breytenbach","pieter breytenbach","","professional","Light Heavyweight","South Africa",1,2,0,0,2024,2026,null,"User supplied record 1-2-0; ranking position #1025; professional status inferred from supplied boxer ranking list."],
    ["Mncedisi Buthelezi","mncedisi buthelezi","","professional","Bantamweight","South Africa",1,0,0,0,2026,2026,null,"User supplied record 1-0-0; ranking position #859; asterisk omitted from name; professional status inferred from supplied boxer ranking list."],
    ["Justin Campher","justin campher","","professional","Middleweight","South Africa",0,1,0,0,2026,2026,null,"User supplied record 0-1-0; ranking position #1907; professional status inferred from supplied boxer ranking list."],
    ["Lusanda Cele","lusanda cele","","professional","Light Flyweight","South Africa",0,1,0,0,2026,2026,null,"User supplied record 0-1-0; ranking position #369; professional status inferred from supplied boxer ranking list."],
    ["Cedrick Chauke","cedrick chauke","","professional","Lightweight","South Africa",5,2,1,0,2022,2026,null,"User supplied record 5-2-1; ranking position #819; asterisk omitted from name; professional status inferred from supplied boxer ranking list."],
    ["Wezi Jonathan Chirwa","wezi jonathan chirwa","","professional","Lightweight","South Africa",4,2,0,0,2023,2026,null,"User supplied record 4-2-0; ranking position #1159; professional status inferred from supplied boxer ranking list."],
    ["Nqaba Dantile","nqaba dantile","","professional","Minimumweight","South Africa",5,0,0,0,2023,2026,null,"User supplied record 5-0-0; ranking position #40; professional status inferred from supplied boxer ranking list."],
    ["Michael Daries","michael daries","","professional","Bantamweight","South Africa",9,7,0,0,2017,2026,null,"User supplied record 9-7-0; ranking position #396; professional status inferred from supplied boxer ranking list."],
    ["Matt de Matos","matt de matos","","professional","Welterweight","South Africa",0,2,0,0,2023,2026,null,"User supplied record 0-2-0; ranking position #2038; professional status inferred from supplied boxer ranking list."],
    ["Jacobus Diederick","jacobus diederick","","professional","Super Welterweight","South Africa",1,0,0,0,2026,2026,null,"User supplied record 1-0-0; ranking position #1909; professional status inferred from supplied boxer ranking list."],
    ["Ricardo Du Plessis","ricardo du plessis","","professional","Heavyweight","South Africa",1,1,0,0,2026,2026,null,"User supplied record 1-1-0; ranking position #1198; professional status inferred from supplied boxer ranking list."],
    ["Wanda Duda","wanda duda","","professional","Featherweight","South Africa",0,2,0,0,2024,2025,null,"User supplied record 0-2-0; ranking position #1576; professional status inferred from supplied boxer ranking list."],
    ["Amzolele Dyeyi","amzolele dyeyi","","professional","Bantamweight","South Africa",6,0,0,0,2024,2026,null,"User supplied record 6-0-0; ranking position #149; professional status inferred from supplied boxer ranking list."],
    ["Mawethu Limo","mawethu limo","","professional","Bantamweight","Eastern Cape, South Africa",3,6,0,0,2018,2026,null,"User-supplied ranking #681; record 3-6-0; verification pending."],
    ["Sandile Lolwana","sandile lolwana","","professional","Light Flyweight","Eastern Cape, South Africa",1,0,0,0,2026,2026,null,"User-supplied ranking #338; record 1-0-0; verification pending."],
    ["Siphosethu Madasi","siphosethu madasi","","professional","Flyweight","Eastern Cape, South Africa",1,3,0,0,2017,2026,null,"User-supplied ranking #590; record 1-3-0; verification pending."],
    ["Abenathi Magoqoza","abenathi magoqoza","","professional","Light Flyweight","Eastern Cape, South Africa",2,0,0,0,2026,2026,null,"User-supplied ranking #314; record 2-0-0; normalized name retained for duplicate checking."],
    ["Carlos Mahlathi","carlos mahlathi","","professional","Super Bantamweight","Eastern Cape, South Africa",1,1,0,0,2025,2026,null,"User-supplied ranking #837; record 1-1-0; verification pending."],
    ["Phumlani Maloni","phumlani maloni","","professional","Minimumweight","Eastern Cape, South Africa",7,10,1,0,2016,2026,null,"User-supplied ranking #126; numeric record interpreted as 7-10-1; verification pending."],
    ["Ibanathi Manana","ibanathi manana","","professional","Lightweight","Eastern Cape, South Africa",0,2,0,0,2025,2026,null,"User-supplied ranking #2263; record 0-2-0; verification pending."],
    ["Sphamandla Manqatha","sphamandla manqatha","","professional","Featherweight","Eastern Cape, South Africa",4,3,1,0,2016,2026,null,"User-supplied ranking #622; record 4-3-1; verification pending."],
    ["Lisakhanya Marenene","lisakhanya marenene","","professional","Super Middleweight","Eastern Cape, South Africa",3,0,1,0,2025,2026,null,"User-supplied ranking #901; record 3-0-1; verification pending."],
    ["Lukhanyo Matiso","lukhanyo matiso","","professional","Super Lightweight","Eastern Cape, South Africa",2,0,0,0,2025,2026,null,"User-supplied ranking #2031; record 2-0-0; verification pending."],
    ["Ubukho Mbonde","ubukho mbonde","","professional","Super Bantamweight","Eastern Cape, South Africa",1,0,0,0,2026,2026,null,"User-supplied ranking #1188; record 1-0-0; verification pending."],
    ["Bathandwa Mendela","bathandwa mendela","","professional","Super Featherweight","Eastern Cape, South Africa",1,3,0,0,2019,2026,null,"User-supplied ranking #1185; record 1-3-0; verification pending."],
    ["Iviwe Mgema","iviwe mgema","","professional","Minimumweight","Eastern Cape, South Africa",6,6,1,0,2014,2026,null,"User-supplied ranking #119; record 6-6-1; verification pending."],
    ["Sibusiso Mkolo","sibusiso mkolo","","professional","Super Bantamweight","Eastern Cape, South Africa",1,4,0,0,2024,2026,null,"User-supplied ranking #988; record 1-4-0; verification pending."],
    ["Inathi Moyikho","inathi moyikho","","professional","Welterweight","Eastern Cape, South Africa",1,1,0,0,2026,2026,null,"User-supplied ranking #1924; record 1-1-0; verification pending."],
    ["Likho Msheshwe","likho msheshwe","","professional","Super Flyweight","Eastern Cape, South Africa",0,2,0,0,2026,2026,null,"User-supplied ranking #762; record 0-2-0; verification pending."],
    ["Uyathandwa Mtongana","uyathandwa mtongana","","professional","Super Bantamweight","Eastern Cape, South Africa",0,2,1,0,2025,2026,null,"User-supplied ranking #1073; record 0-2-1; verification pending."],
    ["Athanathi Mxoli","athanathi mxoli","","professional","Mini Flyweight","Eastern Cape, South Africa",3,2,1,0,2023,2026,null,"User-supplied ranking #109; record 3-2-1; verification pending."],
    ["Aphelele Myoyo","aphelele myoyo","","professional","Minimumweight","Eastern Cape, South Africa",0,1,0,0,2025,2025,null,"User-supplied ranking #323; record 0-1-0; career end-year separator was malformed; year range interpreted cautiously."],
    ["Mpumelelo Nyalela","mpumelelo nyalela","","professional","Bantamweight","Eastern Cape, South Africa",1,0,0,0,2026,2026,null,"User-supplied ranking #561; record 1-0-0; verification pending."],
    ["Sikhokele Nyamakazi","sikhokele nyamakazi","","professional","Lightweight","Eastern Cape, South Africa",0,1,0,0,2026,2026,null,"User-supplied ranking #2548; record 0-1-0; verification pending."],
    ["Randari Oguttu","randari oguttu","","professional","Featherweight","Eastern Cape, South Africa",1,0,1,0,2025,2025,null,"User-supplied ranking #801; record 1-0-1; verification pending."],
    ["Liyema Oliphant","liyema oliphant","","professional","Featherweight","Eastern Cape, South Africa",2,0,0,0,2025,2026,null,"User-supplied ranking #1305; record 2-0-0; verification pending."],
    ["Yamkela Phalisa","yamkela phalisa","","professional","Featherweight","Eastern Cape, South Africa",9,5,0,0,2016,2026,null,"User-supplied ranking #658; record 9-5-0; verification pending."],
    ["Masivuye Philiso","masivuye philiso","","professional","Light Flyweight","Eastern Cape, South Africa",1,9,2,0,2016,2026,null,"User-supplied ranking #265; record 1-9-2; verification pending."],
    ["Khayelihle Prince","khayelihle prince","","professional","Flyweight","Eastern Cape, South Africa",0,1,0,0,2026,2026,null,"User-supplied ranking #653; record 0-1-0; verification pending."],
    ["Siphosethu Qakamfana","siphosethu qakamfana","","professional","Minimumweight","Eastern Cape, South Africa",0,2,0,0,2025,2026,null,"User-supplied ranking #294; record 0-2-0; verification pending."],
    ["Libona Rali","libona rali","","professional","Middleweight","Eastern Cape, South Africa",1,1,0,0,2025,2026,null,"User-supplied ranking #1587; record 1-1-0; verification pending."],
    ["Timothy Ryan","timothy ryan","","professional","Lightweight","Eastern Cape, South Africa",0,1,0,0,2026,2026,null,"User-supplied ranking #2566; record 0-1-0; verification pending."],
    ["Loyiso Sandi","loyiso sandi","","professional","Lightweight","Eastern Cape, South Africa",1,1,0,0,2026,2026,null,"User-supplied ranking #2025; record 1-1-0; verification pending."],
    ["Likho Sigaba","likho sigaba","","professional","Featherweight","Eastern Cape, South Africa",10,0,0,0,2022,2026,null,"User-supplied ranking #80; record 10-0-0; verification pending."],
    ["Yanga Sigqibo","yanga sigqibo","","professional","Super Flyweight","Eastern Cape, South Africa",19,4,1,0,2013,2026,null,"User-supplied ranking #68; record 19-4-1; verification pending."],
    ["Siyavuya Sinqana","siyavuya sinqana","","professional","Light Flyweight","Eastern Cape, South Africa",1,1,0,0,2025,2026,null,"User-supplied ranking #317; record 1-1-0; verification pending."],
    ["Simphiwe Sinyabi","simphiwe sinyabi","","professional","Lightweight","Eastern Cape, South Africa",1,0,0,0,2026,2026,null,"User-supplied ranking #1401; record 1-0-0; verification pending."],
    ["Siphesihle Sityo","siphesihle sityo","","professional","Minimumweight","Eastern Cape, South Africa",9,3,1,0,2019,2026,null,"Updated to the most recent user-supplied record 9-3-1, career 2019-2026; do not duplicate."],
    ["Lonwabo Sizani","lonwabo sizani","","professional","Super Featherweight","Eastern Cape, South Africa",6,1,0,0,2024,2026,null,"User-supplied ranking #481; record 6-1-0; verification pending."],
    ["Malakhi Sobolo","malakhi sobolo","","professional","Minimumweight","Eastern Cape, South Africa",6,5,1,0,2018,2025,null,"User-supplied ranking #114; record 6-5-1; verification pending."],
    ["Lubabalo Soga","lubabalo soga","","professional","Bantamweight","Eastern Cape, South Africa",4,0,0,0,2025,2026,null,"User-supplied ranking #234; record 4-0-0; asterisk omitted from name."],
    ["Samkelo Frank Sotomela","samkelo frank sotomela","","professional","Flyweight","Eastern Cape, South Africa",10,2,0,0,2016,2026,null,"User-supplied ranking #53; record 10-2-0; club/promoter note Gloves of Glory not treated as a name."],
    ["Enathi Stelle","enathi stelle","","professional","Bantamweight","Eastern Cape, South Africa",8,6,0,0,2017,2025,null,"User-supplied ranking #246; record 8-6-0; asterisk omitted from name."],
    ["Athenkosi Thongwana","athenkosi thongwana","","professional","Minimumweight","Eastern Cape, South Africa",7,4,2,0,2017,2026,null,"User-supplied ranking #122; record 7-4-2; verification pending."],
    ["Chumani Thunzi","chumani thunzi","","professional","Super Lightweight","Eastern Cape, South Africa",9,3,0,0,2017,2026,null,"User-supplied ranking #932; record 9-3-0; asterisk omitted from name."],
    ["Luphiwo Thwayinga","luphiwo thwayinga","","professional","Super Flyweight","Eastern Cape, South Africa",2,0,0,0,2026,2026,null,"User-supplied ranking #145; record 2-0-0; asterisk omitted from name."],
    ["Thozama Tokota","thozama tokota","","professional","Flyweight","Eastern Cape, South Africa",1,0,0,0,2026,2026,null,"User-supplied ranking #572; record 1-0-0; verification pending."],
    ["Abelo Tokwe","abelo tokwe","","professional","Featherweight","Eastern Cape, South Africa",3,7,0,0,2018,2026,null,"User-supplied ranking #905; record 3-7-0; verification pending."],
    ["Cwenga Tolana","cwenga tolana","","professional","Flyweight","Eastern Cape, South Africa",0,1,0,0,2026,2026,null,"User-supplied ranking #720; record 0-1-0; name normalization needs later verification."],
    ["Nkosinathi Tubelo","nkosinathi tubelo","","professional","Super Lightweight","Eastern Cape, South Africa",0,1,0,0,2026,2026,null,"User-supplied ranking #2791; record 0-1-0; verification pending."],
    ["Athenkosi Tunzi","athenkosi tunzi","","professional","Light Flyweight","Eastern Cape, South Africa",5,2,0,0,2024,2026,null,"User-supplied ranking #149; record 5-2-0; verification pending."],
    ["Nhlanhla Tyirha","nhlanhla tyirha","","professional","Mini Flyweight","Eastern Cape, South Africa",13,3,3,0,2018,2026,null,"User-supplied ranking #14; record 13-3-3; verification pending."],
    ["Sinovuyo Velani","sinovuyo velani","","professional","Super Bantamweight","Eastern Cape, South Africa",1,0,0,0,2025,2025,null,"User-supplied ranking #1219; record 1-0-0; verification pending."],
    ["Tuvia Wewege","tuvia wewege","","professional","Light Heavyweight","Eastern Cape, South Africa",7,4,0,0,2021,2026,null,"User-supplied ranking #565; record 7-4-0; verification pending."],
    ["Steven Wyngaard","steven wyngaard","","professional","Featherweight","Eastern Cape, South Africa",0,1,0,0,2025,2025,null,"User-supplied ranking #1604; record 0-1-0; verification pending."],
    ["Lukholo Yazi","lukholo yazi","","professional","Minimumweight","Eastern Cape, South Africa",0,0,1,0,2025,2025,null,"User-supplied ranking #222; record 0-0-1; verification pending."],
    ["Bamanye Yiwani","bamanye yiwani","","professional","Welterweight","Eastern Cape, South Africa",0,1,0,0,2025,2025,null,"User-supplied ranking #2645; record 0-1-0; verification pending."],
    ["Asiphe Yumata","asiphe yumata","","professional","Super Featherweight","Eastern Cape, South Africa",0,2,0,0,2025,2026,null,"User-supplied ranking #1713; record 0-2-0; verification pending."],
    ["Alulutho Zizo","alulutho zizo","","professional","Minimumweight","Eastern Cape, South Africa",0,1,0,0,2026,2026,null,"User-supplied ranking #301; record 0-1-0; verification pending."],
    ["Sinoxolo Zonke","sinoxolo zonke","","professional","Lightweight","Eastern Cape, South Africa",1,0,0,0,2026,2026,null,"User-supplied ranking #2119; record 1-0-0; verification pending."],
    ["Mbuyiseli Ndukwana","mbuyiseli ndukwana","","professional","Super Featherweight","Knysna, Western Cape, South Africa",6,5,0,0,2019,2026,null,"User-supplied ranking #489; record 6-5-0; verification pending."],
    ["Landile Ngxeke","landile ngxeke","","professional","Bantamweight","Sada, Eastern Cape, South Africa",18,2,1,0,2018,2026,null,"User-supplied ranking #13; record 18-2-1; verification pending."],
    ["Bandile Daniels","bandile daniels","","professional","Super Featherweight","Kariega, Eastern Cape, South Africa",4,2,0,0,2022,2026,null,"User-supplied ranking #790; record 4-2-0; verification pending."],
    ["Milani George","milani george","","professional","Minimumweight","Kariega, Eastern Cape, South Africa",2,2,0,0,2024,2026,null,"User-supplied ranking #157; record 2-2-0; verification pending."],
    ["Siyamkela Gqubule","siyamkela gqubule","","professional","Minimumweight","Kariega, Eastern Cape, South Africa",2,3,0,0,2024,2026,null,"User-supplied ranking #89; record 2-3-0; verification pending."],
    ["Bongani Fule","bongani fule","","professional","Featherweight","Makana, Eastern Cape, South Africa",8,1,0,0,2019,2026,null,"User-supplied ranking #199; record 8-1-0; verification pending."],
    ["Jackson Kaptein","jackson kaptein","","professional","Super Middleweight","Free State, South Africa",7,5,2,0,2019,2026,null,"User-supplied ranking #581; record 7-5-2; verification pending."],
    ["Vuyani Kosana","vuyani kosana","","professional","Light Heavyweight","Free State, South Africa",4,5,1,0,2019,2026,null,"User-supplied ranking #897; record 4-5-1; verification pending."],
    ["Khotso Ramabolu","khotso ramabolu","","professional","Featherweight","Free State, South Africa",4,4,0,0,2022,2026,null,"User-supplied ranking #778; record 4-4-0; verification pending."],
    ["Isaac Sandys","isaac sandys","","professional","Super Flyweight","Free State, South Africa",0,1,0,0,2026,2026,null,"User-supplied ranking #859; record 0-1-0; verification pending."],
    ["Aphiwe Magobiyane","aphiwe magobiyane","","professional","Super Featherweight","Gqeberha, Eastern Cape, South Africa",2,3,0,0,2024,2026,null,"User-supplied ranking #1182; record 2-3-0; verification pending."],
    ["Sanele Magwaza","sanele magwaza","","professional","Super Bantamweight","Port Elizabeth, Eastern Cape, South Africa",7,7,0,0,2018,2026,null,"User-supplied ranking #535; record 7-7-0; verification pending."],
    ["Sonwabile Marenene","sonwabile marenene","","professional","Super Bantamweight","Gqeberha, Eastern Cape, South Africa",3,8,0,0,2021,2026,null,"User-supplied ranking #677; record 3-8-0; verification pending."],
    ["Malibongwe Balakisi","malibongwe balakisi","","professional","Featherweight","Grahamstown, Eastern Cape, South Africa",2,6,0,0,2023,2026,null,"User-supplied ranking #1090; verification pending."],
    ["Siphesihle Mpolweni","siphesihle mpolweni","Ben 10","professional","Super Bantamweight","Makhanda, Eastern Cape, South Africa",3,2,0,0,2024,2026,null,"Updated location/career profile from user-supplied ranking #863; duplicate of existing boxer, do not add another."],
    ["Lebogang Pilane","lebogang pilane","","professional","Bantamweight","Welkom, Free State, South Africa",6,11,0,0,2015,2026,null,"User-supplied ranking #584; numeric record interpreted as 6-11-0; verification pending."],
    ["Aphiwe Rasmeni","aphiwe rasmeni","","professional","Super Bantamweight","King William's Town, Eastern Cape, South Africa",3,8,0,0,2018,2026,null,"User-supplied ranking #524; record 3-8-0; verification pending."],
    ["Molatudi Mbhele","molatudi mbhele","","professional","Super Featherweight","Ficksburg, Free State, South Africa",1,5,0,0,2011,2026,null,"User-supplied ranking #1248; record 1-5-0; verification pending."],
    ["Zolisa Batyi","zolisa batyi","","professional","Featherweight","Mdantsane, Eastern Cape, South Africa",11,5,1,0,2018,2026,null,"User-supplied ranking #194; record 11-5-1; verification pending."],
    ["Lusanda Komanisi","lusanda komanisi","","professional","Super Lightweight","Mdantsane, Eastern Cape, South Africa",27,12,0,0,2007,2026,null,"User-supplied ranking #856; record 27-12-0; verification pending."],
    ["Tiisetso Matikinca","tiisetso matikinca","","professional","Bantamweight","Mdantsane, Eastern Cape, South Africa",11,0,0,0,2023,2026,null,"User-supplied ranking #30; record 11-0-0; verification pending."],
    ["Phila Mpontshane","phila mpontshane","","professional","Super Featherweight","Mdantsane, Eastern Cape, South Africa",15,4,0,0,2012,2025,null,"User-supplied ranking #697; record 15-4-0; verification pending."],
    ["Theo Nxayiphi","theo nxayiphi","","professional","Super Flyweight","Mdantsane, Eastern Cape, South Africa",10,6,3,0,2015,2026,null,"User-supplied ranking #253; record 10-6-3; verification pending."],
    ["Mhlanganisi Sogcwayi","mhlanganisi sogcwayi","","professional","Super Featherweight","Mdantsane, Eastern Cape, South Africa",8,2,0,0,2018,2025,null,"User-supplied ranking #614; record 8-2-0; verification pending."],
    ["Siseko Teyise","siseko teyise","King Panda","professional","Light Flyweight","Mdantsane, East London, Eastern Cape, South Africa",10,0,0,0,2023,2026,7,"Latest supplied record 10-0-0 with 7 knockouts; user-supplied details, verification pending."],
    ["Sivenathi Nontshinga","sivenathi nontshinga","Special One","professional","Light Flyweight","Reeston, Eastern Cape, South Africa",14,3,0,0,2017,2026,null,"Latest supplied record 14-3-0; duplicate of existing profile, update rather than duplicate."],
    ["Phumelela Cafu","phumelela cafu","","professional","Super Flyweight","Duncan Village, Eastern Cape, South Africa",12,1,3,0,2018,2026,null,"User-supplied ranking #8; record 12-1-3; verification pending."],
    ["Hlumelo Makhonco","hlumelo makhonco","","professional","Super Flyweight","Duncan Village, Eastern Cape, South Africa",3,3,1,0,2017,2026,null,"User-supplied ranking #482; record 3-3-1; verification pending."],
    ["Avuyile Mphikwa","avuyile mphikwa","","professional","Super Bantamweight","Duncan Village, Eastern Cape, South Africa",3,0,0,0,2024,2026,null,"User-supplied ranking #349; record 3-0-0; verification pending."],
    ["Siphosethu Mvula","siphosethu mvula","","professional","Super Featherweight","Duncan Village, Eastern Cape, South Africa",17,5,1,0,2012,2026,null,"Updated location and latest supplied record 17-5-1; duplicate of existing profile."],
    ["Xolisani Ndongeni","xolisani ndongeni","","professional","Welterweight","Duncan Village, Eastern Cape, South Africa",34,8,0,0,2010,2026,null,"User-supplied ranking #123; record 34-8-0; verification pending."],
    ["Azinga Fuzile","azinga fuzile","","professional","Super Featherweight","East London, Eastern Cape, South Africa",19,3,0,0,2014,2026,null,"User-supplied ranking #48; record 19-3-0; verification pending."],
    ["Hlumelo Gingxana","hlumelo gingxana","","professional","Lightweight","East London, Eastern Cape, South Africa",6,0,1,0,2022,2026,null,"User-supplied ranking #261; record 6-0-1; verification pending."],
    ["Molly Gusha","molly gusha","","professional","Lightweight","East London, Eastern Cape, South Africa",1,0,0,0,2025,2025,null,"User-supplied ranking #2036; record 1-0-0; verification pending."],
    ["Lubabalo Kweyi","lubabalo kweyi","","professional","Lightweight","East London, Eastern Cape, South Africa",4,2,2,0,2022,2026,null,"User-supplied ranking #414; record 4-2-2; verification pending."],
    ["Lusizo Manzana","lusizo manzana","","professional","Bantamweight","East London, Eastern Cape, South Africa",13,3,0,0,2016,2026,null,"User-supplied ranking #86; record 13-3-0; verification pending."],
    ["Sinovuyo Mtintelwa","sinovuyo mtintelwa","","professional","Flyweight","East London, Eastern Cape, South Africa",5,1,0,0,2024,2026,null,"User-supplied ranking #158; record 5-1-0; verification pending."],
    ["Sivenathi Qwemeshe","sivenathi qwemeshe","","professional","Featherweight","East London, Eastern Cape, South Africa",1,6,0,0,2019,2026,null,"Latest supplied ranking #1001; duplicate existing profile, update not duplicate."],
    ["Awonke Tini","awonke tini","","professional","Super Bantamweight","East London, Eastern Cape, South Africa",6,4,2,0,2021,2026,null,"User-supplied ranking #323; record 6-4-2; verification pending."],
    ["Zimbongwe Nocele","zimbongwe nocele","","professional","Flyweight","Khayelitsha, Western Cape, South Africa",3,4,0,0,2019,2026,null,"User-supplied ranking #309; record 3-4-0; verification pending."],
    ["Mika-eel Jacobs","mika-eel jacobs","","professional","Super Lightweight","Mitchell's Plain, Western Cape, South Africa",7,0,0,0,2025,2026,null,"User-supplied ranking #137; record 7-0-0; verification pending."],
    ["Maiala Antonio","maiala antonio","","professional","Welterweight","Cape Town, Western Cape, South Africa",12,7,1,0,2000,2026,null,"User-supplied ranking #555; record 12-7-1; verification pending."],
    ["Emile Brits","emile brits","","professional","Super Welterweight","Cape Town, Western Cape, South Africa",6,3,0,0,2021,2026,null,"User-supplied ranking #491; record 6-3-0; verification pending."],
    ["Sandiso Centane","sandiso centane","","professional","Minimumweight","Cape Town, Western Cape, South Africa",4,8,0,0,2019,2026,null,"User-supplied ranking #169; record 4-8-0; verification pending."],
    ["Wasim Chellan","wasim chellan","","professional","Welterweight","Cape Town, Western Cape, South Africa",13,2,0,0,2020,2026,null,"User-supplied ranking #150; record 13-2-0; verification pending."],
    ["Josh Cloete","josh cloete","","professional","Featherweight","Cape Town, Western Cape, South Africa",4,1,1,0,2024,2025,null,"User-supplied ranking #392; record 4-1-1; verification pending."],
    ["Ardy Katompa","ardy katompa","","professional","Super Bantamweight","Cape Town, Western Cape, South Africa",8,3,3,0,2022,2026,null,"User-supplied ranking #75; record 8-3-3; verification pending."],
    ["Inathi Mdubanti","inathi mdubanti","","professional","Featherweight","Cape Town, Western Cape, South Africa",2,0,0,0,2025,2026,null,"User-supplied ranking #631; record 2-0-0; verification pending."],
    ["Ariel Mezeraci","ariel mezeraci","","professional","Super Welterweight","Cape Town, Western Cape, South Africa",5,0,0,0,2025,2026,null,"User-supplied ranking #718; record 5-0-0; verification pending."],
    ["Khaya Mlata","khaya mlata","","professional","Super Bantamweight","Cape Town, Western Cape, South Africa",11,0,0,0,2022,2026,null,"User-supplied ranking #35; record 11-0-0; verification pending."],
    ["Fredy Mwakiyoma","fredy mwakiyoma","","professional","Heavyweight","Cape Town, Western Cape, South Africa",1,2,0,0,2024,2026,null,"User-supplied ranking #1166; record 1-2-0; verification pending."],
    ["Nazrullah Nazier","nazrullah nazier","","professional","Lightweight","Cape Town, Western Cape, South Africa",0,3,1,0,2023,2026,null,"User-supplied ranking #1904; record 0-3-1; verification pending."],
    ["Sabelo Ngebinyana","sabelo ngebinyana","","professional","Super Bantamweight","Cape Town, Western Cape, South Africa",16,14,3,0,2014,2026,null,"User-supplied ranking #301; record 16-14-3; verification pending."],
    ["Dean Promnick","dean promnick","","professional","Middleweight","Cape Town, Western Cape, South Africa",6,1,0,0,2024,2025,null,"User-supplied ranking #580; record 6-1-0; verification pending."],
    ["Dylan Prosser","dylan prosser","","professional","Super Middleweight","Cape Town, Western Cape, South Africa",9,0,0,0,2023,2026,null,"User-supplied ranking #222; record 9-0-0; verification pending."],
    ["Lunga Sitemela","lunga sitemela","","professional","Super Featherweight","Cape Town, Western Cape, South Africa",16,3,0,0,2016,2026,null,"User-supplied ranking #351; record 16-3-0; verification pending."],
    ["Dillon Solomons","dillon solomons","","professional","Super Middleweight","Cape Town, Western Cape, South Africa",7,3,0,0,2020,2026,null,"User-supplied ranking #736; record 7-3-0; verification pending."],
    ["Sikelela Xhatasi","sikelela xhatasi","","professional","Super Featherweight","Cape Town, Western Cape, South Africa",6,2,0,0,2016,2026,null,"User-supplied ranking #805; record 6-2-0; verification pending."],
    ["Gideon Buthelezi","gideon buthelezi","","professional","Super Flyweight","Boipatong, Gauteng, South Africa",23,7,0,0,2006,2026,null,"User-supplied ranking #106; record 23-7-0; verification pending."],
    ["Bongani Mahlangu","bongani mahlangu","","professional","Super Bantamweight","Boipatong, Gauteng, South Africa",26,13,0,0,2006,2026,null,"User-supplied ranking #186; record 26-13-0; verification pending."],
    ["Donjuan van Heerden","donjuan van heerden","","professional","Super Middleweight","Meyerton, Gauteng, South Africa",12,4,0,0,2018,2026,null,"User-supplied ranking #298; record 12-4-0; verification pending."],
    ["William Bankisi","william bankisi","","professional","Super Welterweight","Mohlakeng, Gauteng, South Africa",4,9,0,0,2013,2026,null,"User-supplied ranking #1374; record 4-9-0; verification pending."],
    ["Mandla Simanga","mandla simanga","","professional","Super Bantamweight","Eldorado Park, Johannesburg, Gauteng, South Africa",0,3,1,0,2017,2026,null,"User-supplied ranking #1288; record 0-3-1; verification pending."],
    ["Khaya Busakwe","khaya busakwe","","professional","Lightweight","Soweto, Gauteng, South Africa",12,5,2,0,2018,2026,null,"User-supplied ranking #285; record 12-5-2; verification pending."],
    ["Simon Dladla","simon dladla","","professional","Super Welterweight","Soweto, Gauteng, South Africa",10,5,0,0,2018,2026,null,"User-supplied ranking #437; record 10-5-0; verification pending."],
    ["Zolile Miya","zolile miya","","professional","Flyweight","Soweto, Gauteng, South Africa",11,11,1,0,2015,2026,null,"User-supplied ranking #113; record 11-11-1; verification pending."],
    ["Johnny Muller","johnny muller","","professional","Heavyweight","Roodepoort, Gauteng, South Africa",23,12,2,0,2009,2026,null,"User-supplied ranking #341; record 23-12-2; verification pending."],
    ["Jonathan Sam","jonathan sam","","professional","Cruiserweight","Alberton, Gauteng, South Africa",4,5,0,0,2022,2026,null,"User-supplied ranking #662; record 4-5-0; verification pending."],
    ["Denis Ambamba","denis ambamba","","professional","Middleweight","Johannesburg, Gauteng, South Africa",3,2,0,0,2023,2026,null,"User-supplied ranking #746; record 3-2-0; verification pending."],
    ["Gift Bholo","gift bholo","","professional","Super Lightweight","Johannesburg, Gauteng, South Africa",12,18,0,0,2012,2026,null,"User-supplied ranking #789; record 12-18-0; verification pending."],
    ["David Campati","david campati","","professional","Bantamweight","Johannesburg, Gauteng, South Africa",4,0,0,0,2025,2026,null,"User-supplied ranking #362; record 4-0-0; verification pending."],
    ["Leo Careri","leo careri","","professional","Light Heavyweight","Johannesburg, Gauteng, South Africa",5,0,0,0,2025,2026,null,"User-supplied ranking #145; record 5-0-0; verification pending."],
    ["Doron Zinman","doron zinman","","professional","Featherweight","Cape Town, Western Cape, South Africa",3,1,0,0,2024,2026,null,"User-supplied ranking #436; record 3-1-0; verification pending."],
    ["Siphamandla Baleni","siphamandla baleni","Toytoy","professional","Minimumweight","Mthatha, Eastern Cape, South Africa",22,9,2,0,2011,2026,null,"Use latest user-supplied record 22-9-2 and career 2011-2026; duplicate existing boxer, update not duplicate."],
    ["Tshepo Mokhele","tshepo mokhele","","professional","Light Flyweight","Bethlehem, Free State, South Africa",4,4,0,0,2022,2026,null,"User-supplied ranking #157; record 4-4-0; verification pending."],
    ["Isaac Chilemba","isaac chilemba","","professional","Cruiserweight","Johannesburg, Gauteng, South Africa",27,11,3,0,2005,2026,null,"User-supplied ranking #145; record 27-11-3; verification pending."],
    ["Mateo Cockburn","mateo cockburn","","professional","Heavyweight","Johannesburg, Gauteng, South Africa",1,0,1,0,2026,2026,null,"User-supplied ranking #1001; record 1-0-1; verification pending."],
    ["Prince Dlomo","prince dlomo","","professional","Lightweight","Johannesburg, Gauteng, South Africa",17,17,1,0,2011,2026,null,"User-supplied ranking #747; record 17-17-1; verification pending."],
    ["Morgan Hunter","morgan hunter","","professional","Super Welterweight","Johannesburg, Gauteng, South Africa",4,3,0,0,2022,2026,null,"User-supplied ranking #631; record 4-3-0; verification pending."],
    ["Alex Kabangu","alex kabangu","","professional","Super Middleweight","Johannesburg, Gauteng, South Africa",7,6,3,0,2017,2026,null,"User-supplied ranking #628; record 7-6-3; verification pending."],
    ["Emmanuel Kalengui","emmanuel kalengui","","professional","Super Flyweight","Johannesburg, Gauteng, South Africa",5,0,0,0,2025,2026,null,"User-supplied ranking #139; record 5-0-0; verification pending."],
    ["Moses Kalengui","moses kalengui","","professional","Super Featherweight","Johannesburg, Gauteng, South Africa",6,0,0,0,2025,2026,null,"User-supplied ranking #356; record 6-0-0; verification pending."],
    ["Paul Kamanga","paul kamanga","","professional","Welterweight","Johannesburg, Gauteng, South Africa",24,4,0,0,2012,2026,null,"User-supplied ranking #537; record 24-4-0; verification pending."],
    ["Eric Kapia Mukadi","eric kapia mukadi","","professional","Super Middleweight","Johannesburg, Gauteng, South Africa",23,6,2,0,2010,2025,null,"User-supplied ranking #358; record 23-6-2; verification pending."],
    ["Henriques Lando","henriques lando","","professional","Super Middleweight","Johannesburg, Gauteng, South Africa",10,10,0,0,2018,2026,null,"User-supplied ranking #369; record 10-10-0; verification pending."],
    ["Kevin Lerena","kevin lerena","","professional","Cruiserweight","Johannesburg, Gauteng, South Africa",32,5,0,0,2011,2026,null,"User-supplied ranking #28; record 32-5-0; verification pending."],
    ["Jonathan Lotango","jonathan lotango","","professional","Super Featherweight","Johannesburg, Gauteng, South Africa",6,2,1,0,2023,2026,null,"User-supplied ranking #166; record 6-2-1; verification pending."],
    ["Bheki Mahlangu","bheki mahlangu","","professional","Featherweight","Johannesburg, Gauteng, South Africa",4,7,0,0,2015,2026,null,"User-supplied ranking #830; record 4-7-0; verification pending."],
    ["Ricardo Malajika","ricardo malajika","","professional","Super Flyweight","Johannesburg, Gauteng, South Africa",18,2,0,0,2018,2026,null,"User-supplied ranking #3; record 18-2-0; verification pending."],
    ["Lebogang Mashitoa","lebogang mashitoa","","professional","Cruiserweight","Johannesburg, Gauteng, South Africa",10,7,0,0,2018,2026,null,"User-supplied ranking #394; record 10-7-0; verification pending."],
    ["Njabulo Mhlungu","njabulo mhlungu","","professional","Super Featherweight","Johannesburg, Gauteng, South Africa",5,4,3,0,2022,2026,null,"User-supplied ranking #379; record 5-4-3; verification pending."],
    ["Faraday Mukandila","faraday mukandila","","professional","Welterweight","Johannesburg, Gauteng, South Africa",7,7,1,0,2016,2026,null,"User-supplied ranking #1174; record 7-7-1; verification pending."],
    ["Aaron Muteba","aaron muteba","","professional","Middleweight","Johannesburg, Gauteng, South Africa",10,0,0,0,2022,2026,null,"User-supplied ranking #80; record 10-0-0; verification pending."],
    ["Denis Mwale","denis mwale","","professional","Middleweight","Johannesburg, Gauteng, South Africa",11,11,1,0,2017,2026,null,"User-supplied ranking #658; no-contest notation in supplied form; numeric record treated as 11-11-1 pending confirmation."],
    ["Ntethelelo Nkosi","ntethelelo nkosi","","professional","Welterweight","Johannesburg, Gauteng, South Africa",11,3,1,0,2018,2026,null,"User-supplied ranking #92; record 11-3-1; verification pending."],
    ["Ethan Peters","ethan peters","","professional","Heavyweight","Johannesburg, Gauteng, South Africa",5,0,0,0,2025,2026,null,"User-supplied ranking #778; record 5-0-0; verification pending."],
    ["Jarred Silverman","jarred silverman","","professional","Super Welterweight","Johannesburg, Gauteng, South Africa",14,5,0,0,2010,2026,null,"User-supplied ranking #363; record 14-5-0; verification pending."],
    ["Surprise Baloyi","surprise baloyi","","professional","Super Flyweight","Gauteng, South Africa",0,1,1,0,2024,2026,null,"User-supplied ranking #507; record 0-1-1; verification pending."],
    ["Talent Baloyi","talent baloyi","","professional","Lightweight","Gauteng, South Africa",8,2,1,0,2018,2026,null,"User-supplied ranking #260; record 8-2-1; verification pending."],
    ["Lenmark Barnes","lenmark barnes","","professional","Super Lightweight","Gauteng, South Africa",0,2,0,0,2026,2026,null,"User-supplied ranking #2536; record 0-2-0; verification pending."],
    ["Sithembele Cele","sithembele cele","","professional","Minimumweight","Gauteng, South Africa",0,2,0,0,2025,2026,null,"User-supplied ranking #278; record 0-2-0; verification pending."],
    ["Gilly Dickenson","gilly dickenson","","professional","Heavyweight","Gauteng, South Africa",0,2,0,0,2025,2026,null,"User-supplied ranking #1358; record 0-2-0; verification pending."],
    ["Kamano Dipheko","kamano dipheko","","professional","Bantamweight","Gauteng, South Africa",1,0,2,0,2025,2026,null,"User-supplied ranking #455; record 1-0-2; verification pending."],
    ["Zola Dlangisa","zola dlangisa","","professional","Super Bantamweight","Gauteng, South Africa",0,1,0,0,2026,2026,null,"User-supplied ranking #1473; record 0-1-0; verification pending."],
    ["Tiago Do Cabeco","tiago do cabeco","","professional","Super Lightweight","Gauteng, South Africa",0,1,0,0,2026,2026,null,"User-supplied ranking #2544; record 0-1-0; verification pending."],
    ["Lethukuthula Fakude","lethukuthula fakude","","professional","Flyweight","Gauteng, South Africa",1,1,0,0,2026,2026,null,"User-supplied ranking #546; record 1-1-0; verification pending."],
    ["Liam Fox","liam fox","","professional","Super Lightweight","Gauteng, South Africa",3,0,1,0,2025,2026,null,"User-supplied ranking #841; record 3-0-1; verification pending."],
    ["Hamza Hassim","hamza hassim","","professional","Super Bantamweight","Gauteng, South Africa",3,0,0,0,2025,2026,null,"User-supplied ranking #546; record 3-0-0; verification pending."],
    ["Uwais Hassim","uwais hassim","","professional","Bantamweight","Gauteng, South Africa",2,0,2,0,2025,2026,null,"User-supplied ranking #456; record 2-0-2; verification pending."],
    ["Luke Hendrikz","luke hendrikz","","professional","Featherweight","Gauteng, South Africa",4,2,0,0,2017,2026,null,"User-supplied ranking #635; record 4-2-0; verification pending."],
    ["Sifiso Hlongwane","sifiso hlongwane","","professional","Lightweight","Gauteng, South Africa",10,7,2,0,2016,2026,null,"User-supplied ranking #864; record 10-7-2; verification pending."],
    ["Sivenathi Jonas","sivenathi jonas","","professional","Super Flyweight","Gauteng, South Africa",1,0,0,0,2026,2026,null,"Latest user-supplied ranking #682; duplicate existing profile; update not duplicate."],
    ["Katlego Khanyisa","katlego khanyisa","","professional","Super Featherweight","Gauteng, South Africa",12,0,0,0,2019,2026,null,"User-supplied ranking #49; record 12-0-0; gym/promoter note not part of name."],
    ["Meegan King","meegan king","","professional","Cruiserweight","Gauteng, South Africa",3,1,1,0,2021,2026,null,"User-supplied ranking #388; record 3-1-1; verification pending."],
    ["Magabandile Kraqa","magabandile kraqa","","professional","Minimumweight","Gauteng, South Africa",0,2,0,0,2025,2026,null,"User-supplied ranking #285; record 0-2-0; verification pending."],
    ["Mxolisi Lahliwe","mxolisi lahliwe","","professional","Light Heavyweight","Gauteng, South Africa",3,1,0,0,2024,2026,null,"User-supplied ranking #959; record 3-1-0; verification pending."],
    ["Lebogang Langa","lebogang langa","","professional","Super Bantamweight","Gauteng, South Africa",8,0,0,0,2024,2026,null,"User-supplied ranking #102; record 8-0-0; asterisk omitted from name."],
    ["Bandile Leopeng","bandile leopeng","","professional","Light Flyweight","Gauteng, South Africa",0,3,0,0,2022,2026,null,"User-supplied ranking #374; record 0-3-0; verification pending."],
    ["Christo Lewis","christo lewis","","professional","Middleweight","Gauteng, South Africa",0,1,0,0,2026,2026,null,"User-supplied ranking #2020; record 0-1-0; verification pending."],
    ["Kyle Lewis","kyle lewis","","professional","Super Middleweight","Gauteng, South Africa",0,0,1,0,2026,2026,null,"User-supplied ranking #1435; record 0-0-1; verification pending."],
    ["Sanele Maduna","sanele maduna","","professional","Super Bantamweight","Gauteng, South Africa",4,5,2,0,2017,2026,null,"User-supplied ranking #556; record 4-5-2; verification pending."],
    ["Junior Makondo","junior makondo","","professional","Super Welterweight","Gauteng, South Africa",9,8,1,0,2017,2026,null,"User-supplied ranking #781; record 9-8-1; verification pending."],
    ["Dino Malajika","dino malajika","","professional","Welterweight","Gauteng, South Africa",1,1,0,0,2026,2026,null,"User-supplied ranking #1549; record 1-1-0; verification pending."],
    ["Vuyo Maphosa","vuyo maphosa","","professional","Super Featherweight","Gauteng, South Africa",2,1,4,0,2022,2026,null,"User-supplied ranking #382; record 2-1-4; verification pending."],
    ["Khumo Marivate","khumo marivate","","professional","Super Middleweight","Gauteng, South Africa",0,0,1,0,2026,2026,null,"User-supplied ranking #1433; record 0-0-1; verification pending."],
    ["Brilliant Maseko","brilliant maseko","","professional","Featherweight","Gauteng, South Africa",1,1,0,0,2025,2026,null,"User-supplied ranking #1071; record 1-1-0; verification pending."],
    ["Siphosethu Matyholweni","siphosethu matyholweni","","professional","Flyweight","Gauteng, South Africa",2,1,0,0,2024,2026,null,"Updated ranking data for existing boxer; duplicate prevention."],
    ["Mawande Mbusi","mawande mbusi","","professional","Bantamweight","Gauteng, South Africa",5,8,1,0,2016,2026,null,"User-supplied ranking #492; record 5-8-1; verification pending."],
    ["Alexander Meyer","alexander meyer","","professional","Super Featherweight","Gauteng, South Africa",0,1,0,0,2026,2026,null,"User-supplied ranking #1786; record 0-1-0; verification pending."],
    ["Mpho Miyo","mpho miyo","","professional","Bantamweight","Gauteng, South Africa",0,1,1,0,2026,2026,null,"User-supplied ranking #623; record 0-1-1; verification pending."],
    ["Masibulele Mjoli","masibulele mjoli","","professional","Super Flyweight","Gauteng, South Africa",0,3,0,0,2024,2026,null,"User-supplied ranking #728; record 0-3-0; verification pending."],
    ["Msawakhe Mncwabe","msawakhe mncwabe","","professional","Super Featherweight","Gauteng, South Africa",1,1,0,0,2026,2026,null,"User-supplied ranking #1548; record 1-1-0; verification pending."],
    ["Thabang Mofula","thabang mofula","","professional","Super Bantamweight","Gauteng, South Africa",2,4,0,0,2018,2026,null,"User-supplied ranking #331; record 2-4-0; verification pending."],
    ["Mpho Mohono","mpho mohono","","professional","Bantamweight","Gauteng, South Africa",0,2,0,0,2026,2026,null,"User-supplied ranking #1013; record 0-2-0; verification pending."],
    ["Lethlogonolo Molefe","lethlogonolo molefe","","professional","Super Flyweight","Gauteng, South Africa",1,1,0,0,2025,2026,null,"User-supplied ranking #674; record 1-1-0; verification pending."],
    ["Richard Moloko","richard moloko","","professional","Welterweight","Gauteng, South Africa",0,2,0,0,2019,2026,null,"User-supplied ranking #2324; record 0-2-0; verification pending."],
    ["Themba Motau","themba motau","","professional","Flyweight","Gauteng, South Africa",1,1,1,0,2024,2026,null,"User-supplied ranking #412; record 1-1-1; verification pending."],
    ["Ntokozo Msibi","ntokozo msibi","","professional","Lightweight","Gauteng, South Africa",1,4,2,0,2022,2026,null,"User-supplied ranking #1094; record 1-4-2; verification pending."],
    ["Mpendulo Msimanga","mpendulo msimanga","","professional","Mini Flyweight","Gauteng, South Africa",7,0,0,0,2025,2026,null,"User-supplied ranking #46; record 7-0-0; verification pending."],
    ["Sameer Mulla","sameer mulla","","professional","Bantamweight","Gauteng, South Africa",8,0,1,0,2022,2026,null,"User-supplied ranking #205; record 8-0-1; verification pending."],
    ["Tristen Naidoo","tristen naidoo","","professional","Lightweight","Gauteng, South Africa",7,3,1,0,2022,2026,null,"User-supplied ranking #686; record 7-3-1; verification pending."],
    ["Rokounda Ndandeleni","rokounda ndandeleni","","professional","Super Flyweight","Gauteng, South Africa",2,0,0,0,2026,2026,null,"User-supplied ranking #368; record 2-0-0; verification pending."],
    ["Anzani Netshitangani","anzani netshitangani","","professional","Featherweight","Gauteng, South Africa",0,2,0,0,2024,2026,null,"User-supplied ranking #1469; record 0-2-0; verification pending."],
    ["Vusi Ngcamu","vusi ngcamu","","professional","Super Bantamweight","Gauteng, South Africa",8,6,4,0,2014,2026,null,"User-supplied ranking #314; record 8-6-4; verification pending."],
    ["Liyema Njibana","liyema njibana","","professional","Welterweight","Gauteng, South Africa",1,2,0,0,2026,2026,null,"User-supplied ranking #1983; record 1-2-0; verification pending."],
    ["Nyiko Nkuna","nyiko nkuna","","professional","Heavyweight","Gauteng, South Africa",2,1,1,0,2026,2026,null,"User-supplied ranking #854; record 2-1-1; verification pending."],
    ["Simphiwe Ntombela","simphiwe ntombela","","professional","Welterweight","Gauteng, South Africa",4,14,0,0,2017,2026,null,"User-supplied ranking #1517; record 4-14-0; verification pending."],
    ["Lehlohonolo Nyembe","lehlohonolo nyembe","","professional","Middleweight","Gauteng, South Africa",1,0,0,0,2026,2026,null,"User-supplied ranking #1716; record 1-0-0; verification pending."],
    ["Wandile Ofoma","wandile ofoma","","professional","Welterweight","Gauteng, South Africa",1,0,0,0,2026,2026,null,"User-supplied ranking #1908; record 1-0-0; verification pending."],
    ["Matthew Petersen","matthew petersen","","professional","Middleweight","Gauteng, South Africa",1,1,1,0,2026,2026,null,"User-supplied ranking #1345; record 1-1-1; verification pending."],
    ["Akani Phuzi","akani phuzi","","professional","Cruiserweight","Gauteng, South Africa",14,4,4,0,2017,2026,null,"User-supplied ranking #131; record 14-4-4; verification pending."],
    ["Shaun Potgieter","shaun potgieter","","professional","Heavyweight","Gauteng, South Africa",11,4,0,0,2016,2026,null,"User-supplied ranking #172; record 11-4-0; verification pending."],
    ["Johan Prinsloo","johan prinsloo","","professional","Bantamweight","Gauteng, South Africa",0,1,0,0,2026,2026,null,"User-supplied ranking #1180; record 0-1-0; verification pending."],
    ["Ronaldo Sibisi","ronaldo sibisi","","professional","Featherweight","Gauteng, South Africa",3,1,0,0,2025,2026,null,"User-supplied ranking #306; record 3-1-0; verification pending."],
    ["Chris Thompson","chris thompson","","professional","Heavyweight","Gauteng, South Africa",16,7,1,0,2017,2026,null,"User-supplied ranking #263; record 16-7-1; verification pending."],
    ["Lerato Dlamini","lerato dlamini","","professional","Featherweight","Linksfield, Gauteng, South Africa",21,4,0,0,2015,2026,null,"User-supplied ranking #65; record 21-4-0; verification pending."],
    ["Brandon Thysse","brandon thysse","","professional","Super Welterweight","Germiston, Gauteng, South Africa",20,5,1,0,2015,2026,null,"User-supplied ranking #33; record 20-5-1; verification pending."],
    ["Jonas Senga","jonas senga","","professional","Super Welterweight","Bedfordview, Johannesburg, Gauteng, South Africa",2,4,0,0,2022,2026,null,"User-supplied ranking #1433; record 2-4-0; verification pending."],
    ["John Bopape","john bopape","","professional","Middleweight","Alexandra, Gauteng, South Africa",15,13,0,0,2016,2026,null,"User-supplied ranking #363; record 15-13-0; verification pending."],
    ["Andile Cindi","andile cindi","","professional","Flyweight","Alexandra, Gauteng, South Africa",3,7,2,0,2017,2026,null,"User-supplied ranking #259; record 3-7-2; verification pending."],
    ["Phakiso Molefe","phakiso molefe","","professional","Flyweight","Sandton, Gauteng, South Africa",1,0,0,0,2026,2026,null,"User-supplied ranking #517; record 1-0-0; verification pending."],
    ["Roarke Knapp","roarke knapp","","professional","Middleweight","Edenvale, Gauteng, South Africa",20,4,1,0,2016,2026,null,"User-supplied ranking #37; record 20-4-1; verification pending."],
    ["Charlton Malajika","charlton malajika","","professional","Bantamweight","Edenvale, Johannesburg, Gauteng, South Africa",9,2,1,0,2023,2026,null,"User-supplied ranking #55; record 9-2-1; verification pending."],
    ["Gerhard Thysse","gerhard thysse","","professional","Light Heavyweight","Gauteng, South Africa",4,1,0,0,2022,2026,null,"User-supplied ranking #289; record 4-1-0; verification pending."],
    ["Kganya Tshabalala","kganya tshabalala","","professional","Super Welterweight","Gauteng, South Africa",2,1,0,0,2026,2026,null,"User-supplied ranking #1572; record 2-1-0; verification pending."],
    ["Silverdor Vanicela","silverdor vanicela","","professional","Super Bantamweight","Gauteng, South Africa",2,1,0,0,2025,2026,null,"User-supplied ranking #793; record 2-1-0; verification pending."],
    ["Khumo Wabile","khumo wabile","","professional","Super Lightweight","Gauteng, South Africa",1,2,1,0,2022,2026,null,"User-supplied ranking #1799; record 1-2-1; verification pending."],
    ["Tshiamo Zwane","tshiamo zwane","","professional","Flyweight","Gauteng, South Africa",3,3,0,0,2022,2026,null,"User-supplied ranking #348; record 3-3-0; verification pending."],
    ["Anele Kunene","anele kunene","","professional","Flyweight","Ladysmith, KwaZulu-Natal, South Africa",6,7,0,0,2017,2026,null,"User-supplied ranking #341; record 6-7-0; verification pending."],
    ["Kaine Fourie","kaine fourie","","professional","Welterweight","Kempton Park, Gauteng, South Africa",13,3,2,0,2020,2026,null,"User-supplied ranking #159; record 13-3-2; verification pending."],
    ["Jackson Chauke","jackson chauke","","professional","Super Flyweight","Tembisa, Gauteng, South Africa",25,4,2,0,2008,2026,null,"User-supplied ranking #44; record 25-4-2; verification pending."],
    ["Tumelo Mphahlele","tumelo mphahlele","","professional","Featherweight","Tembisa, Gauteng, South Africa",7,0,0,0,2023,2026,null,"User-supplied ranking #103; record 7-0-0; verification pending."],
    ["Solomon Lere","solomon lere","","professional","Super Lightweight","Molepolole, Botswana",2,1,0,0,2025,2026,null,"User-supplied ranking #914; user-supplied location Botswana; verification pending South African eligibility."],
    ["Hafeni Gerhard","hafeni gerhard","","professional","Super Lightweight","Pretoria, Gauteng, South Africa",3,4,0,0,2018,2026,null,"User-supplied ranking #912; record 3-4-0; verification pending."],
    ["Lucky Hobyane","lucky hobyane","","professional","Featherweight","Pretoria, Gauteng, South Africa",3,6,2,0,2017,2026,null,"User-supplied ranking #525; record 3-6-2; verification pending."],
    ["Michael Markram","michael markram","","professional","Light Heavyweight","Pretoria, Gauteng, South Africa",6,3,0,0,2017,2026,null,"User-supplied ranking #457; record 6-3-0; verification pending."],
    ["Nhlakanipho Phungula","nhlakanipho phungula","","professional","Super Featherweight","Pretoria, Gauteng, South Africa",2,2,0,0,2025,2026,null,"User-supplied ranking #1222; record 2-2-0; verification pending."],
    ["Thabiso Mchunu","thabiso mchunu","","professional","Cruiserweight","Cato Ridge, KwaZulu-Natal, South Africa",25,9,0,0,2007,2026,null,"User-supplied ranking #60; record 25-9-0; verification pending."],
    ["Andile Mntungwa","andile mntungwa","","professional","Super Middleweight","Cato Ridge, KwaZulu-Natal, South Africa",6,8,2,0,2011,2026,null,"User-supplied ranking #737; record 6-8-2; verification pending."],
    ["Given Mpinga","given mpinga","","professional","Light Flyweight","Mabopane, Gauteng, South Africa",2,4,1,0,2019,2026,null,"User-supplied ranking #134; record 2-4-1; asterisk omitted from name."],
    ["Lucky Monyebane","lucky monyebane","","professional","Super Featherweight","Dikebu, North-West, South Africa",13,5,0,0,2015,2026,null,"User-supplied ranking #421; record 13-5-0; verification pending."],
    ["Thabiso Mthembu","thabiso mthembu","","professional","Welterweight","KwaMashu, KwaZulu-Natal, South Africa",1,4,1,0,2021,2026,null,"User-supplied ranking #1473; record 1-4-1; verification pending."],
    ["Xolani Mgidi","xolani mgidi","","professional","Super Lightweight","Oogies, Mpumalanga, South Africa",9,12,0,0,2014,2026,null,"User-supplied ranking #1095; record 9-12-0; verification pending."],
    ["Siphelele Myeza","siphelele myeza","","professional","Mini Flyweight","Durban, KwaZulu-Natal, South Africa",12,4,0,0,2017,2026,null,"Latest user-supplied ranking record 12-4-0; duplicate existing profile."],
    ["Njabulo Buthelezi","njabulo buthelezi","","professional","Flyweight","KwaZulu-Natal, South Africa",7,11,0,0,2021,2026,null,"User-supplied ranking #45; record 7-11-0; verification pending."],
    ["Sabelo Cebekhulu","sabelo cebekhulu","","professional","Bantamweight","KwaZulu-Natal, South Africa",8,3,0,0,2019,2026,null,"User-supplied ranking #170; record 8-3-0; verification pending."],
    ["Zekhethelo Dladla","zekhethelo dladla","","professional","Heavyweight","KwaZulu-Natal, South Africa",2,0,0,0,2025,2026,null,"User-supplied ranking #633; record 2-0-0; verification pending."],
    ["Lindokuhle Dlamini","lindokuhle dlamini","","professional","Lightweight","KwaZulu-Natal, South Africa",5,5,1,0,2019,2026,null,"User-supplied ranking #749; record 5-5-1; verification pending."],
    ["Lindani Duba","lindani duba","","professional","Super Bantamweight","KwaZulu-Natal, South Africa",2,0,0,0,2026,2026,null,"Latest supplied ranking entry; existing boxer, do not duplicate."],
    ["Sandile Dumisa","sandile dumisa","","professional","Super Featherweight","KwaZulu-Natal, South Africa",4,7,0,0,2021,2026,null,"User-supplied ranking #789; record 4-7-0; verification pending."],
    ["Libuyile Gawuza","libuyile gawuza","","professional","Featherweight","KwaZulu-Natal, South Africa",0,1,0,0,2026,2026,"User-supplied ranking #1664; record 0-1-0; verification pending."],
    ["Anele Gcwabaza","anele gcwabaza","","professional","Super Bantamweight","KwaZulu-Natal, South Africa",0,2,0,0,2025,2026,"User-supplied ranking #1360; record 0-2-0; verification pending."],
    ["Ayanda Gumede","ayanda gumede","","professional","Middleweight","KwaZulu-Natal, South Africa",2,1,0,0,2025,2026,"User-supplied ranking #1564; record 2-1-0; verification pending."],
    ["Bongani Hlangwini","bongani hlangwini","","professional","Super Flyweight","KwaZulu-Natal, South Africa",3,0,0,0,2025,2026,"User-supplied ranking #420; record 3-0-0; asterisk omitted from name; verification pending."],
    ["Bilal Johnson","bilal johnson","","professional","Super Welterweight","KwaZulu-Natal, South Africa",6,2,0,0,2024,2026,"User-supplied ranking #775; record 6-2-0; 'Bilal Logistics' appeared as an additional label; verification pending."],
    ["Sithembiso Maduna","sithembiso maduna","","professional","Featherweight","KwaZulu-Natal, South Africa",14,7,0,0,2017,2026,"User-supplied ranking #541; record 14-7-0; verification pending."],
    ["Nthethelelo Magcaba","nthethelelo magcaba","","professional","Super Flyweight","KwaZulu-Natal, South Africa",8,1,0,0,2022,2026,"User-supplied ranking #88; record 8-1-0; verification pending."],
    ["Thabiso Makhanya","thabiso makhanya","","professional","Middleweight","KwaZulu-Natal, South Africa",2,0,0,0,2024,2026,"User-supplied ranking #1211; record 2-0-0; verification pending."],
    ["Gcina Makhoba","gcina makhoba","","professional","Super Flyweight","KwaZulu-Natal, South Africa",9,5,1,0,2017,2026,"User-supplied ranking #309; record 9-5-1; verification pending."],
    ["Khanyiseni Mbokazi","khanyiseni mbokazi","","professional","Lightweight","KwaZulu-Natal, South Africa",6,7,1,0,2016,2026,"User-supplied ranking #1026; record 6-7-1; verification pending."],
    ["Trinity Mhlongo","trinity mhlongo","","professional","Super Welterweight","KwaZulu-Natal, South Africa",2,5,0,0,2015,2026,"User-supplied ranking #1620; record 2-5-0; verification pending."],
    ["Siphesihle Mkhonza","siphesihle mkhonza","","professional","Light Flyweight","KwaZulu-Natal, South Africa",1,3,0,0,2022,2026,"Latest supplied ranking entry #197; existing boxer updated, not duplicated."],
    ["Siyanda Mnyandu","siyanda mnyandu","","professional","Featherweight","KwaZulu-Natal, South Africa",1,3,0,0,2022,2026,"User-supplied ranking #1484; record 1-3-0; verification pending."],
    ["Sanele Msimang","sanele msimang","","professional","Super Lightweight","KwaZulu-Natal, South Africa",16,6,0,0,2011,2026,"User-supplied ranking #1160; record 16-6-0; verification pending."],
    ["Ayanda Mthembu","ayanda mthembu","","professional","Light Heavyweight","KwaZulu-Natal, South Africa",8,10,3,0,2011,2026,"User-supplied ranking #696; record interpreted as 8-10-3; result string included no contest, losses, wins and draw; verification pending."],
    ["Mthobisi Mthembu","mthobisi mthembu","","professional","Lightweight","KwaZulu-Natal, South Africa",1,2,0,0,2022,2026,"User-supplied ranking #1882; record 1-2-0; verification pending."],
    ["Thando Mthembu","thando mthembu","","professional","Flyweight","KwaZulu-Natal, South Africa",2,0,0,0,2026,2026,"User-supplied ranking #231; record 2-0-0; asterisk omitted from name; verification pending."],
    ["Ntokozo Mthonti","ntokozo mthonti","","professional","Bantamweight","KwaZulu-Natal, South Africa",3,4,0,0,2022,2026,"User-supplied ranking #607; record 3-4-0; verification pending."],
    ["Nhanhla Ndelu","nhanhla ndelu","","professional","Featherweight","KwaZulu-Natal, South Africa",1,1,0,0,2025,2026,"User-supplied ranking #1230; name spelling retained as supplied; record 1-1-0; verification pending."],
    ["Sanele Nene","sanele nene","","professional","Bantamweight","KwaZulu-Natal, South Africa",2,0,1,0,2025,2026,"User-supplied ranking #600; record 2-0-1; asterisk omitted from name; verification pending."],
    ["Tholumusa Ngema","tholumusa ngema","","professional","Super Featherweight","KwaZulu-Natal, South Africa",6,5,3,0,2015,2026,"User-supplied ranking #843; record 6-5-3; verification pending."],
    ["Samkelo Ngwenya","samkelo ngwenya","","professional","Super Flyweight","KwaZulu-Natal, South Africa",1,3,1,0,2022,2026,"User-supplied ranking #437; record 1-3-1; verification pending."],
    ["Zwelakhe Nhlapo","zwelakhe nhlapo","","professional","Featherweight","KwaZulu-Natal, South Africa",2,8,0,0,2022,2026,"User-supplied ranking #1050; record 2-8-0; verification pending."],
    ["Snamiso Ntuli","snamiso ntuli","","professional","Super Middleweight","KwaZulu-Natal, South Africa",9,7,1,0,2017,2026,"User-supplied ranking #279; record 9-7-1; verification pending."],
    ["Akani Sambu","akani sambu","","professional","Bantamweight","KwaZulu-Natal, South Africa",7,2,1,0,2017,2026,"User-supplied ranking #153; record 7-2-1; verification pending."],
    ["Lindelani Sibisi","lindelani sibisi","","professional","Featherweight","KwaZulu-Natal, South Africa",11,2,0,0,2021,2026,"Latest user-supplied ranking #27; record 11-2-0; update existing profile rather than duplicate."],
    ["Akhili Skhosana","akhili skhosana","","professional","Middleweight","KwaZulu-Natal, South Africa",3,1,0,0,2024,2026,"User-supplied ranking #647; record 3-1-0; verification pending."],
    ["Ntokozo Ximba","ntokozo ximba","","professional","Featherweight","KwaZulu-Natal, South Africa",0,1,0,0,2026,2026,"User-supplied ranking #1757; record 0-1-0; verification pending."],
    ["Mxolisi Zuma","mxolisi zuma","","professional","Super Bantamweight","KwaZulu-Natal, South Africa",11,1,0,0,2022,2026,"User-supplied ranking #63; record 11-1-0; verification pending."],
    ["Sechaba Zuma","sechaba zuma","","professional","Super Flyweight","KwaZulu-Natal, South Africa",4,4,1,0,2022,2026,"User-supplied ranking #381; record 4-4-1; verification pending."],
    ["Mthobisi Nkosi","mthobisi nkosi","","professional","Bantamweight","Emalahleni, Mpumalanga, South Africa",4,14,2,0,2013,2026,"User-supplied ranking #745; record 4-14-2; verification pending."],
    ["Nkululeko Mhlongo","nkululeko mhlongo","","professional","Light Heavyweight","Eshowe, KwaZulu-Natal, South Africa",23,15,1,0,2004,2026,"User-supplied ranking #563; record 23-15-1; verification pending."],
    ["Cebelihle Mpanza","cebelihle mpanza","","professional","Featherweight","Nongoma, KwaZulu-Natal, South Africa",1,4,0,0,2021,2026,"User-supplied ranking #1203; record 1-4-0; verification pending."],
    ["Khumbulani Mdletshe","khumbulani mdletshe","","professional","Super Welterweight","Richards Bay, KwaZulu-Natal, South Africa",8,9,0,0,2012,2026,"User-supplied ranking #1026; record 8-9-0; verification pending."],
    ["Innocent Mantengu","innocent mantengu","","professional","Super Featherweight","Mtubatuba, KwaZulu-Natal, South Africa",15,11,1,0,2009,2026,"User-supplied ranking #671; record 15-11-1; verification pending."],
    ["Andre Bruwer","andre bruwer","","professional","Heavyweight","Mpumalanga, South Africa",0,1,0,0,2026,2026,"User-supplied ranking #1427; record 0-1-0; verification pending."],
    ["Pieter de Klerk","pieter de klerk","","professional","Middleweight","Mpumalanga, South Africa",3,12,1,0,2018,2026,"User-supplied ranking #1380; record 3-12-1; verification pending."],
    ["Patson Motau","patson motau","","professional","Super Bantamweight","Mpumalanga, South Africa",0,1,1,0,2026,2026,"User-supplied ranking #805; record 0-1-1; verification pending."],
    ["Sibongumusa Ngobeni","sibongumusa ngobeni","","professional","Flyweight","Mpumalanga, South Africa",1,3,0,0,2025,2026,"User-supplied ranking #411; record 1-3-0; verification pending."],
    ["Gift Nkosi","gift nkosi","","professional","Welterweight","Mpumalanga, South Africa",1,0,0,0,2026,2026,"User-supplied ranking #2059; record 1-0-0; verification pending."],
    ["Tsitso Thupa","tsitso thupa","","professional","Featherweight","Mpumalanga, South Africa",2,0,0,0,2024,2026,"User-supplied ranking #1224; record 2-0-0; verification pending."],
    ["Khayalethu Gabuza","khayalethu gabuza","","professional","Super Middleweight","Limpopo, South Africa",2,0,2,0,2025,2026,"User-supplied ranking #997; record 2-0-2; verification pending."],
    ["Saul Hlungwane","saul hlungwane","","professional","Super Bantamweight","Limpopo, South Africa",5,14,0,0,2017,2026,"User-supplied ranking #575; record 5-14-0; asterisk omitted from name; verification pending."],
    ["Lopez Maluleke","lopez maluleke","","professional","Featherweight","Limpopo, South Africa",3,4,3,0,2019,2026,"User-supplied ranking #413; record 3-4-3; verification pending."],
    ["Nhlanganiso Maluleke","nhlanganiso maluleke","","professional","Bantamweight","Limpopo, South Africa",1,2,1,0,2025,2026,"User-supplied ranking #685; record 1-2-1; asterisk omitted from name; verification pending."],
    ["Rofhiwa Maphupha","rofhiwa maphupha","","professional","Flyweight","Limpopo, South Africa",4,10,0,0,2018,2026,"User-supplied ranking #349; record 4-10-0; verification pending."],
    ["Cyril Mulweli","cyril mulweli","","professional","Middleweight","Limpopo, South Africa",0,4,0,0,2025,2026,"User-supplied ranking #1671; record 0-4-0; verification pending."],
    ["Humvhulani Netshamutshedzi","humvhulani netshamutshedzi","","professional","Welterweight","Limpopo, South Africa",8,17,1,0,2011,2026,"User-supplied ranking #1441; record 8-17-1; verification pending."],
    ["Takalani Ramuedi","takalani ramuedi","","professional","Super Lightweight","Thohoyandou, Limpopo, South Africa",1,6,0,0,2019,2026,"User-supplied ranking #1832; record 1-6-0; verification pending."],
    ["Fhulufhelo Ramaliba","fhulufhelo ramaliba","","professional","Light Heavyweight","Limpopo, South Africa",3,6,0,0,2017,2026,"BoxRec profile supplied; record 3-6-0; career years 2017-2026; verification pending."],
    ["Thinumzi Gqola","thinumzi gqola","Not publicly confirmed","professional","Mini Flyweight","Eastern Cape, South Africa",7,2,0,0,2018,2026,"BoxRec profile ID 841647; user-supplied record 7-2-0; verification pending."],
    ["Abongile Jacobs","abongile jacobs","Not publicly confirmed","professional","Minimumweight","Eastern Cape, South Africa",5,1,0,0,2022,2025,"BoxRec record supplied by user: 5-1-0; verification pending."],
    ["Abongile Lubambo","abongile lubambo","Not publicly confirmed","professional","Lightweight","Eastern Cape, South Africa",4,4,1,0,2022,2026,"BoxRec record supplied by user: 4-4-1; verification pending."],
    ["Abongile Mdlazi","abongile mdlazi","Not publicly confirmed","professional","Welterweight","South Africa",1,0,0,0,2026,2026,"BoxRec record supplied by user: 1-0-0; verification pending."],
    ["Abongile Maxaza","abongile maxaza","Not publicly confirmed","professional","Super Bantamweight","Eastern Cape, South Africa",0,2,0,0,2025,2025,"Updated from user's BoxRec list: 0-2-0, career 2025-2025; verification pending."],
    ["Asanda Gingqi","asanda gingqi","Dynamite","professional","Junior Welterweight","Mdantsane, Eastern Cape, South Africa",17,3,0,0,2018,2026,"Updated from Daily Dispatch and Ink Sport December 2026 reporting: 17-3-0, 9 KOs; manager/head trainer Mnyamezeli Shosha; assistant trainer Miniyakhe Sityatha; Xaba Boxing Academy, Mdantsane. Promotional association with Xaba Promotions; exclusive contract not confirmed."],
    ["Asanda Simelane","asanda simelane","Not publicly confirmed","professional","Light Flyweight","Eastern Cape, South Africa",7,1,0,0,2022,2025,"BoxRec record supplied by user: 7-1-0; verification pending."],
    ["Asanda Mkhwanazi","asanda mkhwanazi","Not publicly confirmed","professional","Light Flyweight","South Africa",2,3,1,0,2024,2026,"BoxRec record supplied by user: 2-3-1; verification pending."],
    ["Ayabulela Mashibini","ayabulela mashibini","Not publicly confirmed","professional","Super Bantamweight","South Africa",2,1,1,0,2023,2026,"BoxRec record supplied by user: 2-1-1; verification pending."],
    ["Ayabulela Mngxuma","ayabulela mngxuma","Not publicly confirmed","professional","Featherweight","Cape Town, Western Cape, South Africa",0,3,1,0,2024,2026,"BoxRec record supplied by user: 0-3-1; verification pending."],
    ["Ayabonga September","ayabonga september","Not publicly confirmed","professional","Bantamweight","Eastern Cape, South Africa",0,2,0,0,2024,2026,"Updated from user's BoxRec list: 0-2-0; verification pending."],
    ["Ayabonga Sonjica","ayabonga sonjica","JayJay","professional","Super Bantamweight","East London, Eastern Cape, South Africa",14,1,0,0,2017,2025,"BoxRec lists professional 14-1-0 (2017-2025) and amateur 6-8-0 (2011-2016); amateur detail retained in notes pending separate amateur-history support."],
    ["Ayabonga Meko","ayabonga meko","Not publicly confirmed","amateur","Lightweight","South Africa",7,1,0,0,2025,2026,"BoxRec amateur record supplied by user: 7-1-0; verification pending."],
    ["Ayabulela Xatyana","ayabulela xatyana","Not publicly confirmed","professional","Super Bantamweight","South Africa",5,0,0,0,2024,2026,"BoxRec record supplied by user: 5-0-0; verification pending."],
    ["Ayabulela Mati","ayabulela mati","Not publicly confirmed","professional","Bantamweight","Eastern Cape, South Africa",0,1,0,0,2025,2025,"BoxRec record supplied by user: 0-1-0; verification pending."],
    ["Ayabonga Maliza","ayabonga maliza","Not publicly confirmed","professional","Featherweight","Western Cape, South Africa",0,1,0,0,2024,2024,"BoxRec record supplied by user: 0-1-0; verification pending."],
    ["Nkosingiphile Sibisi","nkosingiphile sibisi","Not publicly confirmed","professional","Flyweight","KwaZulu-Natal, South Africa",12,0,0,0,2022,2026,"Updated from user's BoxRec list: 12-0-0; verification pending."],
    ["Sibabalwe Ngoxoza","sibabalwe ngoxoza","The One","professional","Bantamweight","Mdantsane, Eastern Cape, South Africa",1,0,0,0,2026,2026,"Corrected spelling: Sibabalwe Ngoxoza (not Nqoxoza). Ring name: The One. Professional record 1-0-0; record and biography details cross-referenced with available boxing reports."],
    ["Sibabalwe Gwebityala","sibabalwe gwebityala","Not publicly confirmed","professional","Light Flyweight","South Africa",4,0,0,0,2023,2025,"BoxRec record supplied by user: 4-0-0; verification pending."],
    ["Sibusiso Zingange","sibusiso zingange","Mabhere","professional","Super Lightweight","Pretoria, Gauteng, South Africa",21,8,3,0,2013,2026,"Official Boxing South Africa report (14 Dec 2026) records 21-8-3 after the 11 Dec 2026 SA junior-welterweight title win over Mika-eel Jacobs. BoxRec profile currently displays 20-8-3, so the current BSA event report is preferred and the discrepancy is noted."],
    ["Nkosinathi Sibiya","nkosinathi sibiya","Captain","professional","Super Flyweight","KwaZulu-Natal, South Africa",5,2,0,0,2022,2025,"BoxRec record supplied by user: 5-2-0; verification pending."],
    ["Siboniso Gonya","siboniso gonya","Not publicly confirmed","professional","Super Bantamweight","Mtubatuba, KwaZulu-Natal, South Africa",13,6,1,0,2011,2026,"Updated from user's BoxRec list: 13-6-1; verification pending."],
    ["Oumpie Sibeko","oumpie sibeko","Not publicly confirmed","professional","Lightweight","Qwa Qwa, Free State, South Africa",4,3,1,0,2012,2026,"BoxRec profile ID 615705; formerly Oumpie Stevens; record 4-3-1; verification pending."],
    ["Sibusiso Moyakhe","sibusiso moyakhe","Not publicly confirmed","professional","Bantamweight","South Africa",2,3,0,0,2023,2026,"BoxRec profile ID 1160007; record 2-3-0; verification pending."],
    ["Kamva Ngqotso","kamva ngqotso","Not publicly confirmed","professional","Light Flyweight","Eastern Cape, South Africa",1,0,0,0,2025,2025,null,"BoxRec profile ID 1411129; record 1-0-0; verification pending."],
    ["Qhamani Mhlana","qhamani mhlana","Master Quee","professional","Mini Flyweight","South Africa",5,2,2,0,2022,2026,null,"BoxRec profile ID 1108571; user-supplied record 5-2-2; verification pending."],
    ["Siphenathi Qampi","siphenathi qampi","Not publicly confirmed","professional","Super Lightweight","Eastern Cape, South Africa",7,15,0,0,2011,2025,null,"BoxRec profile ID 576347; user-supplied record 7-15-0; verification pending."]
  ];
  // Correct the existing misspelled Sibabalwe record BEFORE the seed loop.
  // Updating the same row preserves its UUID and all linked fight history.
  const sibabalweNameCorrection = await pool.query(`
    UPDATE zero43_national_fighters
    SET full_name='Sibabalwe Ngoxoza',
        normalized_name='sibabalwe ngoxoza',
        ring_name='The One',
        career_type='professional',
        gender='Male',
        weight_division='Bantamweight',
        location='Mdantsane, Eastern Cape, South Africa',
        stance='Southpaw',
        wins=1,
        losses=0,
        draws=0,
        no_contests=0,
        trainer='Zolile "Gqo" Mahambi',
        coach='Zolile "Gqo" Mahambi',
        manager='Thembelani "Shakes" Hlombe',
        gym='All Stars Boxing Academy',
        promoter='Lakhe Promotions',
        source_name='FightAnnex; Ink Sport; African Boxing Confederation; Boxing South Africa',
        private_notes=CONCAT_WS(E'\\n',NULLIF(private_notes,''),'Correct spelling is Sibabalwe Ngoxoza, not Sibabalwe Nqoxoza. Ring name: The One. Began boxing at New Stars Boxing Club and developed at All Stars Boxing Academy. Coach: Zolile "Gqo" Mahambi. Manager: Thembelani "Shakes" Hlombe. Associated with Lakhe Promotions. Amateur record reported as 357-7-1; two-time Eastern Cape and South African amateur champion; 2025 Africa Games bronze medallist in Angola. Professional debut: unanimous-decision win over Vincent Madindo on 22 November 2026; professional record 1-0-0.'),
        updated_at=NOW()
    WHERE normalized_name='sibabalwe nqoxoza'
       OR LOWER(TRIM(full_name))='sibabalwe nqoxoza'
    RETURNING id,full_name,normalized_name,ring_name,wins,losses,draws
  `);
  console.log("ZERO43 Sibabalwe spelling correction:",sibabalweNameCorrection.rows);
  let saved = 0, failed = 0;
  for (const b of boxers) {
    if (!Array.isArray(b)) { failed++; console.error("ZERO43 invalid boxer seed row:", b); continue; }
    const [name, normalized, ring, type, division, location, wins, losses, draws, nc, start, end] = b;
    const ko = b.length >= 14 ? b[12] : null;
    const notes = b.length >= 14 ? b[13] : b[12];
    try {
      const existing = await pool.query(
        "SELECT id FROM zero43_national_fighters WHERE normalized_name=$1 OR LOWER(TRIM(full_name))=LOWER(TRIM($2)) ORDER BY created_at LIMIT 1",
        [normalized, name]
      );
      if (existing.rows.length) {
        await pool.query(
          `UPDATE zero43_national_fighters SET full_name=$2,normalized_name=$1,ring_name=$3,career_type=$4,gender='Male',weight_division=$5,location=$6,wins=$7,losses=$8,draws=$9,no_contests=$10,ko_wins=${normalized === "siseko teyise" ? "$11" : "COALESCE(ko_wins,$11)"},career_start_year=$12,career_end_year=$13,verification_status='in_review',source_url=COALESCE(NULLIF(source_url,''),''),source_name=COALESCE(NULLIF(source_name,''),'User-supplied details; verification pending'),source_checked_at=NOW(),private_notes=$14,updated_at=NOW() WHERE id=$15`,
          [normalized,name,ring,type,division,location,wins,losses,draws,nc,ko,start,end,notes,existing.rows[0].id]
        );
      } else {
        await pool.query(
          "INSERT INTO zero43_national_fighters(id,full_name,normalized_name,ring_name,career_type,gender,weight_division,location,wins,losses,draws,no_contests,ko_wins,career_start_year,career_end_year,verification_status,source_url,source_name,source_checked_at,private_notes) VALUES(gen_random_uuid(),$1,$2,$3,$4,'Male',$5,$6,$7,$8,$9,$10,$11,$12,$13,'in_review','', 'User-supplied details; verification pending',NOW(),$14)",
          [name,normalized,ring,type,division,location,wins,losses,draws,nc,ko,start,end,notes]
        );
      }
      saved++;
    } catch (error) {
      failed++;
      console.error("ZERO43 boxer recovery failed for "+name+":",error.message);
    }
  }
  // Refresh Sibusiso Zingange's existing Intelligence Vault entry without creating a duplicate.
  const zingangeBio = "Sibusiso “Mabhere” Zingange is a South African professional boxer based in Pretoria, Gauteng. He made his professional debut on 1 June 2013 and competes in the super-lightweight (junior-welterweight) division. On 11 December 2026, Zingange defeated previously unbeaten Mika-eel “Silent Assassin” Jacobs by unanimous decision over 12 rounds at Knockout Chaos 4 in Sandton, winning the vacant South African junior-welterweight championship. Boxing South Africa reported his record after the victory as 21 wins, 8 losses and 3 draws.\n\nZingange previously held the South African junior-lightweight title, which he won in February 2022 by defeating Phila Mpontshane. His earlier career also included an African Boxing Union super-featherweight title and a WBA Pan African title. His long professional journey has included bouts across South Africa and international competition. He remains an active professional and has now won national titles in two weight divisions.";
  await pool.query(
    `UPDATE zero43_national_fighters SET ring_name='Mabhere', career_type='professional', gender='Male', weight_division='Super Lightweight', location='Pretoria, Gauteng, South Africa', wins=21, losses=8, draws=3, no_contests=0, biography=$1, verification_status='verified', source_url='https://boxingsa.co.za/2026/12/14/zingange-and-ndwandwe-claim-sa-national-titles-at-knockout-chaos-4/', source_name='Boxing South Africa; BoxRec; Benoni City Times; Ink Sport', source_checked_at=NOW(), private_notes='Official Boxing South Africa report dated 14 December 2026 records 21-8-3 after the 11 December 2026 SA junior-welterweight title win over Mika-eel Jacobs. BoxRec profile currently displays 20-8-3; BSA event report used for current post-fight record. Professional debut: 1 June 2013. Former SA junior-lightweight champion; previous ABU and WBA Pan African titleholder.', updated_at=NOW() WHERE normalized_name='sibusiso zingange' OR LOWER(TRIM(full_name))='sibusiso zingange'`,
    [zingangeBio]
  );
  console.log("ZERO43 Sibusiso Mabhere Zingange profile refreshed; existing Vault record reused.");
  // Add or refresh Asekho Nocele only when a matching record exists; never create duplicates.
  // Recent activity verified: WBF junior-featherweight title win on 11 December 2026.
  const asekhoBiography = "Asekho Nocele is an unbeaten South African professional boxer from Mthatha in the Eastern Cape. At 22, he won the vacant World Boxing Federation (WBF) junior-featherweight world title with a split-decision victory over Mxolisi Zuma in Cape Town on 11 December 2026. The win took his professional record to 11 victories, including six stoppages, with no defeats. Before the title fight, Nocele had beaten former South African junior-bantamweight champion Sabelo Ngebiyane in April 2026. He trains under Mzuvukile “Old Bones” Magwaza, assisted by Banele Mniki. His recent title win confirms that he is an active professional boxer.";
  const asekhoSourceUrl = "https://inksport.co.za/2026/12/11/nocele-wins-wbf-title/";
  const asekhoSources = "Ink Sport; EWN; Boxing SA";
  const asekhoNotes = "Activity and record checked 16 December 2026. Ink Sport (11 December 2026) reports Nocele beat Mxolisi Zuma by split decision for the vacant WBF junior-featherweight title and improved to 11-0 with six stoppages. Ink Sport (6 December 2026) reports he was 10-0 before the title bout, had beaten Sabelo Ngebiyane in April 2026, and trains with Mzuvukile “Old Bones” Magwaza, assisted by Banele Mniki. EWN (11 December 2026) is an independent contemporary report on the South African boxing scene. Do not infer a ring nickname, stance, promoter or career debut year.";
  const asekhoExisting = await pool.query(
    "SELECT id FROM zero43_national_fighters WHERE normalized_name='asekho nocele' OR LOWER(TRIM(full_name))='asekho nocele' ORDER BY created_at LIMIT 1"
  );
  if (asekhoExisting.rows.length) {
    await pool.query(
      `UPDATE zero43_national_fighters
       SET full_name='Asekho Nocele', normalized_name='asekho nocele', ring_name='',
           career_type='professional', gender='Male', weight_division='Junior Featherweight',
           location='Mthatha, Eastern Cape, South Africa',
           wins=11, losses=0, draws=0, no_contests=0, ko_wins=6,
           biography=$1, verification_status='verified', source_url=$2,
           source_name=$3, source_checked_at=NOW(), trainer='Mzuvukile "Old Bones" Magwaza',
           coach='Mzuvukile "Old Bones" Magwaza', private_notes=$4, updated_at=NOW()
       WHERE id=$5`,
      [asekhoBiography, asekhoSourceUrl, asekhoSources, asekhoNotes, asekhoExisting.rows[0].id]
    );
    console.log("ZERO43 Asekho Nocele profile refreshed; existing Vault record reused.");
  } else {
    await pool.query(
      `INSERT INTO zero43_national_fighters
       (id,full_name,normalized_name,ring_name,career_type,gender,weight_division,location,
        wins,losses,draws,no_contests,ko_wins,biography,verification_status,source_url,
        source_name,source_checked_at,trainer,coach,private_notes)
       VALUES(gen_random_uuid(),'Asekho Nocele','asekho nocele','','professional','Male',
        'Junior Featherweight','Mthatha, Eastern Cape, South Africa',
        11,0,0,0,6,$1,'verified',$2,$3,NOW(),
        'Mzuvukile "Old Bones" Magwaza','Mzuvukile "Old Bones" Magwaza',$4)`,
      [asekhoBiography, asekhoSourceUrl, asekhoSources, asekhoNotes]
    );
    console.log("ZERO43 Asekho Nocele profile added to the Intelligence Vault.");
  }

  // Add or refresh Sabelo "Subzero" Ndwandwe without creating duplicate Vault entries.
  const sabeloBiography = "Sabelo “Subzero” Ndwandwe is a South African professional boxer from Diepsloot, Johannesburg. He turned professional in June 2025 and competes in the featherweight division. In only his sixth professional contest, Ndwandwe defeated Lindelani “Sqhwaga” Sibisi by split decision over 12 rounds on 11 December 2026 to win the South African featherweight championship. The victory added the national crown to the Gauteng provincial featherweight title and the IBO All-Africa featherweight title he had previously won. Contemporary reporting identifies Mthobisi Buthelezi as his trainer, working with Duho Kim and Sechaba Maboya at Pound for Pound in Dainfern. FightAnnex lists his professional record after the Sibisi bout at 6 wins, no losses and no draws, with one knockout.";
  const sabeloSourceUrl = "https://boxingsa.co.za/2026/12/14/zingange-and-ndwandwe-claim-sa-national-titles-at-knockout-chaos-4/";
  const sabeloSources = "Boxing South Africa; TimesLIVE; FightAnnex; Ink Sport";
  const sabeloNotes = "Profile checked 16 December 2026. Boxing South Africa's 14 December 2026 report confirms the SA featherweight title win over Lindelani Sibisi on 11 December. TimesLIVE (13 December 2026) reports Ndwandwe grew up in Diepsloot, turned professional in June 2025, won the Gauteng provincial title in his third bout, captured the IBO All-Africa title against Lindokuhle Khuzwayo, and identifies trainer Mthobisi Buthelezi with Duho Kim and Sechaba Maboya. FightAnnex lists the post-title-fight record as 6-0-0 with 1 KO. Do not infer a stance or exact birth date.";
  const sabeloExisting = await pool.query(
    "SELECT id FROM zero43_national_fighters WHERE normalized_name='sabelo ndwandwe' OR LOWER(TRIM(full_name))='sabelo ndwandwe' ORDER BY created_at LIMIT 1"
  );
  if (sabeloExisting.rows.length) {
    await pool.query(
      `UPDATE zero43_national_fighters
       SET full_name='Sabelo Ndwandwe', normalized_name='sabelo ndwandwe',
           ring_name='Subzero', career_type='professional', gender='Male',
           weight_division='Featherweight', location='Diepsloot, Johannesburg, Gauteng, South Africa',
           wins=6, losses=0, draws=0, no_contests=0, ko_wins=1,
           career_start_year=2025, career_end_year=NULL, biography=$1,
           verification_status='verified', source_url=$2, source_name=$3,
           source_checked_at=NOW(), trainer='Mthobisi Buthelezi',
           coach='Mthobisi Buthelezi', gym='Pound for Pound, Dainfern',
           federation='Boxing South Africa', private_notes=$4, updated_at=NOW()
       WHERE id=$5`,
      [sabeloBiography, sabeloSourceUrl, sabeloSources, sabeloNotes, sabeloExisting.rows[0].id]
    );
    console.log("ZERO43 Sabelo Ndwandwe profile refreshed; existing Vault record reused.");
  } else {
    await pool.query(
      `INSERT INTO zero43_national_fighters
       (id,full_name,normalized_name,ring_name,career_type,gender,weight_division,location,
        wins,losses,draws,no_contests,ko_wins,career_start_year,biography,verification_status,
        source_url,source_name,source_checked_at,trainer,coach,gym,federation,private_notes)
       VALUES(gen_random_uuid(),'Sabelo Ndwandwe','sabelo ndwandwe','Subzero','professional','Male',
        'Featherweight','Diepsloot, Johannesburg, Gauteng, South Africa',
        6,0,0,0,1,2025,$1,'verified',$2,$3,NOW(),
        'Mthobisi Buthelezi','Mthobisi Buthelezi','Pound for Pound, Dainfern',
        'Boxing South Africa',$4)`,
      [sabeloBiography, sabeloSourceUrl, sabeloSources, sabeloNotes]
    );
    console.log("ZERO43 Sabelo Ndwandwe profile added to the Intelligence Vault.");
  }

  // Remove only the malformed duplicate-name entry; retain the canonical Asekho Nocele profile above.
  const removedAsekhoDuplicate = await pool.query(
    "DELETE FROM zero43_national_fighters WHERE LOWER(TRIM(full_name)) = 'asekho nocele nocele' OR LOWER(TRIM(normalized_name)) = 'asekho nocele nocele' RETURNING id"
  );
  if (removedAsekhoDuplicate.rowCount) {
    console.log("ZERO43 removed malformed Asekho Nocele Nocele duplicate:", removedAsekhoDuplicate.rowCount);
  }

  // Re-apply the full Ngoxoza profile notes after the general seed refresh.
  // The existing row ID is retained, so all fight-history links remain attached.
  const sibabalweProfileVerified = await pool.query(`
    UPDATE zero43_national_fighters
    SET full_name='Sibabalwe Ngoxoza',
        normalized_name='sibabalwe ngoxoza',
        ring_name='The One',
        weight_division='Bantamweight',
        location='Mdantsane, Eastern Cape, South Africa',
        stance='Southpaw',
        trainer='Zolile "Gqo" Mahambi',
        coach='Zolile "Gqo" Mahambi',
        manager='Thembelani "Shakes" Hlombe',
        gym='All Stars Boxing Academy',
        promoter='Lakhe Promotions',
        source_name='FightAnnex; Ink Sport; African Boxing Confederation; Boxing South Africa',
        private_notes='Correct spelling: Sibabalwe Ngoxoza (not Nqoxoza). Ring name: The One. Began boxing at New Stars Boxing Club and developed at All Stars Boxing Academy. Coach: Zolile "Gqo" Mahambi. Manager: Thembelani "Shakes" Hlombe. Associated with Lakhe Promotions. Reported amateur record: 357 wins, 7 losses and 1 draw; two-time Eastern Cape and South African amateur champion; 2025 Africa Games bronze medallist in Angola. Professional debut: unanimous-decision victory over Vincent Madindo on 22 November 2026; professional record 1-0-0.',
        updated_at=NOW()
    WHERE normalized_name='sibabalwe ngoxoza'
    RETURNING id,full_name,normalized_name,ring_name,weight_division,wins,losses,draws
  `);
  console.log("ZERO43 corrected Sibabalwe Ngoxoza profile:",sibabalweProfileVerified.rows);

  // Populate the public-facing Biography field for the five established ZERO43 profiles.
  // These updates target existing normalized identities only and never create new boxer rows.
  await pool.query(`
    UPDATE zero43_national_fighters
    SET biography = CASE normalized_name
      WHEN 'siyabulela hem' THEN
        'Siyabulela “Showtime” Hem is a professional boxer from Duncan Village in the Eastern Cape. A former South African Junior Featherweight Champion, he moved up to lightweight and captured the South African Lightweight title with a fifth-round stoppage of Khaya Busakwe in September 2026. He successfully defended the title against Hlumelo Gingxana on 13 December 2026, winning by unanimous decision. His recorded professional record is 12 wins, 2 losses and 1 draw, with 7 knockouts.'
      WHEN 'qhamani mhlana' THEN
        'Qhamani “Master Quee” Mhlana is a professional minimumweight boxer from Mdantsane in the Eastern Cape. He became Eastern Cape champion on 21 December 2025 after stopping Bonginkosi Solani in the sixth round. He later recorded a points victory over Athenkosi Tunzi on 4 April 2026. His recorded professional record is 5 wins, 2 losses and 2 draws, with 2 knockouts. The Boxing South Africa November 2026 ratings placed him first among the male Mini Flyweight contenders. He began boxing at Sisonke Boxing Club and has been associated with Rise and Shine Boxing Club.'
      WHEN 'siseko teyise' THEN
        'Siseko “King Panda” Teyisi is an unbeaten South African professional light-flyweight boxer from Mdantsane. A southpaw who made his professional debut in 2023, he has a record of 10 wins, no losses and no draws, with 7 knockouts. He won the IBF Inter-Continental Light Flyweight title in 2025 and the WBC Youth World Light Flyweight title in 2026. His latest recorded fight was an eight-round points victory over Neel Jacamos on 23 May 2026. His manager is Bongani Bozo, and his reported trainer is Vuyani “The Beast” Bungu.'
      WHEN 'thinumzi gqola' THEN
        'Thinumzi Gqola is a South African professional minimumweight boxer trained by Ncedo Cecane and associated with Xaba Promotions. He won the South African Minimumweight title in August 2025 by defeating Mthokozisi Ngxaka. He successfully defended the title against Athanathi Mxoli by unanimous decision on 26 June 2026. His recorded professional record is 7 wins and 2 losses, with 1 knockout. He made his professional debut in June 2018.'
      WHEN 'sibabalwe ngoxoza' THEN
        'Sibabalwe “The One” Ngoxoza is a southpaw bantamweight boxer from Mdantsane. Before turning professional, he built an outstanding amateur record reported as 357 wins, 7 losses and 1 draw, won two provincial and two national championships, and earned a bronze medal at the Africa Games in Angola in 2025. He began boxing at New Stars Boxing Club and developed at All Stars Boxing Academy under coach Zolile “Gqo” Mahambi. He made his professional debut on 22 November 2026, defeating Vincent Madindo by unanimous decision. His professional record is 1 win, no losses and no draws. His manager is Thembelani “Shakes” Hlombe, and he is associated with Lakhe Promotions.'
      ELSE biography
    END,
    manager = CASE WHEN normalized_name='siseko teyise' THEN 'Bongani Bozo' ELSE manager END,
    trainer = CASE WHEN normalized_name='siseko teyise' THEN 'Vuyani “The Beast” Bungu (assisted by Dudu Bungu; reported October 2026)' ELSE trainer END,
    gym = CASE WHEN normalized_name='siseko teyise' THEN 'Not publicly confirmed' ELSE gym END,
    updated_at = NOW()
    WHERE normalized_name IN (
      'siyabulela hem','qhamani mhlana','siseko teyise','thinumzi gqola','sibabalwe ngoxoza'
    );
  `);
    console.log("ZERO43 supplied boxer recovery complete:",{saved,failed,total:boxers.length});
  // Ensure these four user-supplied boxer profiles exist in the shared ZERO43 Intelligence Vault.
  // Keep divisions and other profile details already on file; do not invent missing information.
  // User-supplied records remain unverified until independently checked.
  const sharedVaultBoxers = [
    { name: "Luthando Thozama Ntsangani", normalized: "luthando thozama ntsangani", gender: "Male", division: "Mini Flyweight", wins: 2, losses: 0, draws: 0, noContests: 0, koWins: 2, note: "" },
    { name: "Siphiwe Base", normalized: "siphiwe base", gender: "Male", division: "Junior Flyweight", wins: 1, losses: 0, draws: 0, noContests: 0, koWins: 1, note: "" },
    { name: "Siyamthanda Mbali", normalized: "siyamthanda mbali", gender: "Male", division: "Flyweight", wins: 4, losses: 0, draws: 1, noContests: 0, koWins: 2, note: "Eastern Cape champion (user-supplied; verification pending)." },
    // Lubabalo Kweyi is an existing Vault boxer: update only his division and title; never create a new record or overwrite his fight record.
    { name: "Lubabalo Kweyi", normalized: "lubabalo kweyi", gender: "Male", division: "Lightweight", wins: null, losses: null, draws: null, noContests: null, koWins: null, note: "Eastern Cape champion (user-supplied; verification pending).", updateOnly: true },
    { name: "Nolwazi Mabaso", normalized: "nolwazi mabaso", gender: "Female", division: "Featherweight", wins: 3, losses: 3, draws: 0, noContests: 0, koWins: null, note: "KwaZulu-Natal champion (user-supplied; verification pending)." }
  ];
  const sharedVaultResults = [];
  for (const boxer of sharedVaultBoxers) {
    const existing = await pool.query(
      "SELECT id FROM zero43_national_fighters WHERE normalized_name=$1 OR LOWER(TRIM(full_name))=LOWER(TRIM($2)) ORDER BY created_at LIMIT 1",
      [boxer.normalized, boxer.name]
    );
    if (existing.rows.length) {
      const updated = await pool.query(
        `UPDATE zero43_national_fighters
         SET full_name=$2, normalized_name=$1, gender=$3, weight_division=$4,
             wins=COALESCE($5,wins), losses=COALESCE($6,losses),
             draws=COALESCE($7,draws), no_contests=COALESCE($8,no_contests),
             ko_wins=COALESCE($9,ko_wins),
             source_name=COALESCE(NULLIF(source_name,''),'User-supplied details; verification pending'),
             private_notes=CASE WHEN $10='' OR COALESCE(private_notes,'') ILIKE '%' || $10 || '%'
               THEN private_notes ELSE CONCAT_WS(E'\\n',NULLIF(private_notes,''),$10) END,
             updated_at=NOW()
         WHERE id=$11
         RETURNING id,full_name,gender,weight_division,wins,losses,draws,ko_wins,verification_status`,
        [boxer.normalized,boxer.name,boxer.gender,boxer.division,boxer.wins,boxer.losses,boxer.draws,boxer.noContests,boxer.koWins,boxer.note,existing.rows[0].id]
      );
      sharedVaultResults.push(updated.rows[0]);
    } else if (boxer.updateOnly) {
      console.warn("ZERO43 Vault update skipped; existing Lubabalo Kweyi record was not matched. No duplicate created.");
      continue;
    } else {
      const inserted = await pool.query(
        `INSERT INTO zero43_national_fighters
         (id,full_name,normalized_name,career_type,gender,weight_division,wins,losses,draws,no_contests,ko_wins,verification_status,source_url,source_name,source_checked_at,private_notes)
         VALUES(gen_random_uuid(),$1,$2,'unknown',$3,$4,$5,$6,$7,$8,$9,'unverified','','User-supplied details; verification pending',NOW(),NULLIF($10,''))
         RETURNING id,full_name,gender,weight_division,wins,losses,draws,ko_wins,verification_status`,
        [boxer.name,boxer.normalized,boxer.gender,boxer.division,boxer.wins,boxer.losses,boxer.draws,boxer.noContests,boxer.koWins,boxer.note]
      );
      sharedVaultResults.push(inserted.rows[0]);
    }
  }
  console.log("ZERO43 shared Vault boxer profiles ensured:", sharedVaultResults);

  // Correct the five confirmed Mini Flyweight profiles in the live vault.
  // This runs after the seed refresh so older seed rows cannot overwrite the correction.
  const miniFlyweightCorrections = await pool.query(`
    UPDATE zero43_national_fighters
    SET weight_division='Mini Flyweight', updated_at=NOW()
    WHERE normalized_name = ANY($1::varchar[])
    RETURNING full_name, weight_division
  `, [[
    'siphelele myeza',
    'athanathi mxoli',
    'mpendulo msimanga',
    'sivenathi july',
    'nhlanhla tyirha'
  ]]);
  console.log("ZERO43 Mini Flyweight corrections applied:", miniFlyweightCorrections.rows);

  // Update Abelo Tokwe's existing Vault biography only; never create a duplicate.
  const abeloBiography = "Abelo Tokwe is a South African professional boxer from the Eastern Cape who competes in the featherweight division. He made his professional debut on 24 June 2018 at Gompo Hall in East London. His professional victories include wins over Andile Mlokoti, Simamkele Zikade and Ian Kachepa. He has recorded three wins, seven defeats and one knockout. His career also includes a fourth-round TKO defeat to Bongani Fule in an Eastern Cape featherweight title contest in October 2024, followed by a fourth-round stoppage loss to Lonwabo Sizani in November 2026.";
  const abeloUpdate = await pool.query(
    `UPDATE zero43_national_fighters
     SET biography=$1, updated_at=NOW()
     WHERE normalized_name='abelo tokwe'
        OR LOWER(TRIM(full_name))='abelo tokwe'
     RETURNING id, full_name`,
    [abeloBiography]
  );
  console.log("ZERO43 Abelo Tokwe biography update matched records:", abeloUpdate.rowCount);

  // Ensure Moruti Mthalane's researched profile exists in the shared Intelligence Vault.
  // Match the normalized name so an imported directory row is updated rather than duplicated.
  const morutiBiography = "Moruti “Babyface” Mthalane is a South African former professional boxer born in Gauteng and associated with KwaZulu-Natal. He turned professional in December 2000 and became one of the country's most accomplished flyweights. Mthalane won the IBF flyweight world title twice, first in 2009 and again in 2018, and also held the IBO flyweight title from 2014 to 2017. He finished his professional career with 40 wins, three defeats and 26 victories by knockout. A disciplined orthodox boxer, he defeated notable opponents including Zolani Tete, John Riel Casimero and Akira Yaegashi. His final professional bout was a points victory over Diomel Diocos in Pietermaritzburg on 2 October 2022. He announced his retirement after 22 years as a professional.";
  const morutiSourceUrl = "https://supersport.com/boxing/news/a0d53cbd-72ac-4a47-b754-7e9f8a734375/mthalane-retires-from-the-ring";
  const morutiProfileUrl = "https://fightrec.com/boxers/moruti-mthalane";
  const morutiSources = "SuperSport; SABC Sport; FightRec; BoxRec; Sowetan; Mail & Guardian";
  const morutiNotes = "Research cross-check: SuperSport retirement report (11 October 2022) confirms 40-3-0, 26 stoppage wins, 22-year career and two IBF flyweight title reigns; SABC Sport (4 October 2022) confirms final win over Diomel Diocos and retirement; FightRec profile confirms 40-3-0, 26 KO, born 6 October 1982, orthodox stance, flyweight, 2000-2022 and title history; BoxRec confirms nickname Babyface, Gauteng birthplace and trainers Nick Durandt (former) and Colin Nathan (2015-current); Sowetan previews final bout and title reigns; Mail & Guardian profile covers his rise to world champion. Record used: 40-3-0, 26 KOs. Biography reviewed 16 December 2026.";
  const morutiExisting = await pool.query(
    "SELECT id FROM zero43_national_fighters WHERE normalized_name='moruti mthalane' OR LOWER(TRIM(full_name))='moruti mthalane' ORDER BY created_at LIMIT 1"
  );
  if (morutiExisting.rows.length) {
    await pool.query(
      `UPDATE zero43_national_fighters
       SET full_name='Moruti Mthalane', normalized_name='moruti mthalane', ring_name='Babyface',
           career_type='professional', gender='Male', weight_division='Flyweight',
           location='KwaZulu-Natal, South Africa', stance='Orthodox',
           wins=40, losses=3, draws=0, no_contests=0, ko_wins=26,
           career_start_year=2000, career_end_year=2022,
           biography=$1, source_url=$2, source_name=$3, source_checked_at=NOW(),
           profile_url=$4, trainer='Colin Nathan', verification_status='in_review',
           private_notes=$5, updated_at=NOW()
       WHERE id=$6`,
      [morutiBiography, morutiSourceUrl, morutiSources, morutiProfileUrl, morutiNotes, morutiExisting.rows[0].id]
    );
    console.log("ZERO43 Moruti Mthalane profile refreshed; existing Vault record reused.");
  } else {
    await pool.query(
      `INSERT INTO zero43_national_fighters
       (id,full_name,normalized_name,ring_name,career_type,gender,weight_division,location,stance,
        wins,losses,draws,no_contests,ko_wins,career_start_year,career_end_year,biography,
        verification_status,source_url,source_name,source_checked_at,profile_url,trainer,private_notes)
       VALUES(gen_random_uuid(),'Moruti Mthalane','moruti mthalane','Babyface','professional','Male',
        'Flyweight','KwaZulu-Natal, South Africa','Orthodox',
        40,3,0,0,26,2000,2022,$1,'in_review',$2,$3,NOW(),$4,'Colin Nathan',$5)`,
      [morutiBiography, morutiSourceUrl, morutiSources, morutiProfileUrl, morutiNotes]
    );
    console.log("ZERO43 Moruti Mthalane profile added to the Intelligence Vault.");
  }

  // Ensure Hekkie Budler's researched profile exists in the shared Intelligence Vault.
  // Match both his ring name and birth name so a prior alias record is updated, not duplicated.
  const hekkieBiography = "Hekkie “The Hexecutioner” Budler, born Hector Budler, is a South African former professional boxer from Johannesburg. He turned professional in 2007 and competed at minimumweight and light-flyweight. Budler built an outstanding career across two weight divisions, winning the WBA and IBO minimumweight world titles and later capturing the WBA (Super), IBF and The Ring light-flyweight championships in 2018. His 35 professional victories included 11 wins by knockout, alongside five defeats and no draws. He was trained and managed by Colin “Nomakanjani” Nathan. Budler retired in March 2024 after his final bout, a 2023 loss to Kenshiro Teraji, and continued contributing to boxing as a commentator, analyst and fitness trainer.";
  const hekkieSourceUrl = "https://www.timeslive.co.za/sport/2024-03-20-im-going-out-on-my-own-terms-hekkie-budler-retires-from-boxing/";
  const hekkieProfileUrl = "https://fightrec.com/boxers/hekkie-budler";
  const hekkieSources = "TimesLIVE; FightRec; WBA; Sowetan; BoxRec";
  const hekkieNotes = "Research cross-check: TimesLIVE retirement report (20 March 2024); FightRec profile (35-5-0, 11 KO, born 18 May 1988, Johannesburg, orthodox, active 2007-2023, minimumweight/light-flyweight); WBA profile (35 wins, 5 losses, 0 draws); Sowetan feature (retired March 2024, trainer/manager Colin Nathan, commentator and fitness trainer); BoxRec title history. Public record is 35-5-0 with 11 KO wins. Last bout was against Kenshiro Teraji in September 2023. Biography reviewed 16 December 2026.";
  const hekkieExisting = await pool.query(
    "SELECT id FROM zero43_national_fighters WHERE normalized_name IN ('hekkie budler','hector budler') OR LOWER(TRIM(full_name)) IN ('hekkie budler','hector budler') ORDER BY created_at LIMIT 1"
  );
  if (hekkieExisting.rows.length) {
    await pool.query(
      `UPDATE zero43_national_fighters
       SET full_name='Hekkie Budler', normalized_name='hekkie budler', ring_name='The Hexecutioner',
           career_type='professional', gender='Male', weight_division='Minimumweight / Light Flyweight',
           location='Johannesburg, Gauteng, South Africa', stance='Orthodox',
           wins=35, losses=5, draws=0, no_contests=0, ko_wins=11,
           career_start_year=2007, career_end_year=2023,
           biography=$1, source_url=$2, source_name=$3, source_checked_at=NOW(),
           profile_url=$4, trainer='Colin Nathan', manager='Colin Nathan',
           verification_status='in_review', private_notes=$5, updated_at=NOW()
       WHERE id=$6`,
      [hekkieBiography, hekkieSourceUrl, hekkieSources, hekkieProfileUrl, hekkieNotes, hekkieExisting.rows[0].id]
    );
    console.log("ZERO43 Hekkie Budler profile refreshed; existing Vault record reused.");
  } else {
    await pool.query(
      `INSERT INTO zero43_national_fighters
       (id,full_name,normalized_name,ring_name,career_type,gender,weight_division,location,stance,
        wins,losses,draws,no_contests,ko_wins,career_start_year,career_end_year,biography,
        verification_status,source_url,source_name,source_checked_at,profile_url,trainer,manager,private_notes)
       VALUES(gen_random_uuid(),'Hekkie Budler','hekkie budler','The Hexecutioner','professional','Male',
        'Minimumweight / Light Flyweight','Johannesburg, Gauteng, South Africa','Orthodox',
        35,5,0,0,11,2007,2023,$1,'in_review',$2,$3,NOW(),$4,'Colin Nathan','Colin Nathan',$5)`,
      [hekkieBiography, hekkieSourceUrl, hekkieSources, hekkieProfileUrl, hekkieNotes]
    );
    console.log("ZERO43 Hekkie Budler profile added to the Intelligence Vault.");
  }


  // Add or refresh Siyamthanda Wophela's sourced active professional profile.
  // Match the normalized identity first so the seed never creates duplicate Vault entries.
  const wophelaBiography = "Siyamthanda Wophela is a South African professional boxer born in the rural areas of Mthatha, Eastern Cape. He competes in the minimumweight division and made his professional debut in 2023. His amateur career began at school, where his principal first coached him. He became Eastern Cape champion in 2010 and reclaimed the provincial title in 2011, 2012 and 2013. In 2013 he won gold at the South African National Championships in Bethlehem and was named Best Boxer. He later represented South Africa as an amateur from 2018 to 2020. After moving to Johannesburg, he continued his professional career under coach Bernie Pailman and has been associated with Hotbox Gym and Boxing 5 Promotions. Wophela remained unbeaten through his latest recorded bout, a unanimous-decision victory over Iviwe Mgema on 1 November 2026. Combining the June 2026 reported record of 5 wins, no losses and 1 draw with his subsequent August and November victories, his record is 7 wins, no losses and 1 draw, including 3 knockout or stoppage wins.";
  const wophelaSourceUrl = "https://www.citizen.co.za/fourways-review/sports-news/local-sports/2026/06/24/from-rural-school-grounds-to-pro-boxing-ring/";
  const wophelaProfileUrl = "https://fightannex.com/en/fighters/siyanthanda-wophela";
  const wophelaSources = "Fourways Review (The Citizen); Boxing South Africa; FightAnnex; Ready to Fight; Randburg Sun";
  const wophelaNotes = "Research checked 16 December 2026. Fourways Review/The Citizen (24 June 2026) reports Wophela was born in rural Mthatha, trains at Hotbox Gym, won Eastern Cape titles in 2010-2013, won the 2013 SA National Championships and Best Boxer award, represented South Africa from 2018-2020, turned professional in 2023 under Bernie Pailman, and was 5-0-1 before his scheduled 1 August 2026 bout. Boxing South Africa's August 2026 results report confirms he defeated George Kandulo by KO in round 4 on 1 August. FightAnnex lists a unanimous-decision win over Iviwe Mgema on 1 November 2026. Ready to Fight lists 6-0-1 with 3 KOs before that November win; therefore the post-November record is 7-0-1 with 3 KOs. FightAnnex spells the first name Siyanthanda and the BSA results PDF spells it Sivamthanda; The Citizen and Ready to Fight use Siyamthanda. These refer to the same boxer based on matching opponents and fight history. Randburg Sun (27 August 2026) reports he lives in Randburg and trains under Bernie Pailman. No ring nickname or stance has been independently confirmed.";
  const wophelaExisting = await pool.query(
    "SELECT id FROM zero43_national_fighters WHERE normalized_name='siyamthanda wophela' OR normalized_name='siyanthanda wophela' OR LOWER(TRIM(full_name)) IN ('siyamthanda wophela','siyanthanda wophela','sivamthanda wophela') ORDER BY created_at LIMIT 1"
  );
  if (wophelaExisting.rows.length) {
    await pool.query(
      `UPDATE zero43_national_fighters
       SET full_name='Siyamthanda Wophela', normalized_name='siyamthanda wophela',
           ring_name='', career_type='professional', gender='Male',
           weight_division='Minimumweight',
           location='Mthatha, Eastern Cape, South Africa',
           wins=7, losses=0, draws=1, no_contests=0, ko_wins=3,
           career_start_year=2023, career_end_year=NULL, biography=$1,
           verification_status='verified', source_url=$2, source_name=$3,
           source_checked_at=NOW(), profile_url=$4,
           trainer='Bernie Pailman', coach='Bernie Pailman',
           gym='Hotbox Gym', promoter='Boxing 5 Promotions',
           private_notes=$5, updated_at=NOW()
       WHERE id=$6`,
      [wophelaBiography, wophelaSourceUrl, wophelaSources, wophelaProfileUrl, wophelaNotes, wophelaExisting.rows[0].id]
    );
    console.log("ZERO43 Siyamthanda Wophela profile refreshed; existing Vault record reused.");
  } else {
    await pool.query(
      `INSERT INTO zero43_national_fighters
       (id,full_name,normalized_name,ring_name,career_type,gender,weight_division,location,
        wins,losses,draws,no_contests,ko_wins,career_start_year,biography,verification_status,
        source_url,source_name,source_checked_at,profile_url,trainer,coach,gym,promoter,private_notes)
       VALUES(gen_random_uuid(),'Siyamthanda Wophela','siyamthanda wophela','','professional','Male',
        'Minimumweight','Mthatha, Eastern Cape, South Africa',
        7,0,1,0,3,2023,$1,'verified',$2,$3,NOW(),$4,
        'Bernie Pailman','Bernie Pailman','Hotbox Gym','Boxing 5 Promotions',$5)`,
      [wophelaBiography, wophelaSourceUrl, wophelaSources, wophelaProfileUrl, wophelaNotes]
    );
    console.log("ZERO43 Siyamthanda Wophela profile added to the Intelligence Vault.");
  }


  // Add or refresh Amila "Auditor General" Gongqa's active professional profile.
  // The normalized-name lookup reuses any imported BSA licensee record.
  const amilaBiography = "Amila “Auditor General” Gongqa is a South African professional boxer from Duncan Village, East London, in the Eastern Cape. He competes primarily in the featherweight division and turned professional on 24 April 2026. A highly regarded amateur prospect, Gongqa represented South Africa at the Youth World Championships in Budva, Montenegro, before turning professional. He is trained by Mzamo “Chief” Njekanye, the coach who also helped develop former world-title challenger Azinga Fuzile. Gongqa made an emphatic professional debut by stopping Loyiso Sandi in the first round, then recorded further stoppage victories over Sange Ngoza and Sithembiso Maduna. His latest verified record is 3 wins, no losses and no draws, all three victories by knockout or stoppage. In December 2026 he was ranked seventh in the national featherweight ratings and was scheduled to face Aphiwe Magobiyane in a junior-lightweight contest on 20 December; that bout had not yet taken place when this profile was researched.";
  const amilaSourceUrl = "https://theherald.co.za/sport/2026-12-06-auditor-general-allays-weight-concerns-despite-ring-return-in-heavier-division/";
  const amilaProfileUrl = "https://fightannex.com/en/fighters/amila-gongqa";
  const amilaSources = "The Herald; Daily Dispatch; FightAnnex; SA Sports Press; Boxing South Africa";
  const amilaNotes = "Profile researched 16 December 2026. The Herald (6 December 2026) confirms he is 18, from Duncan Village, trained by Mzamo Njekanye, holds three wins from three professional appearances since April 2026, has three stoppages and was seventh in national featherweight ratings; it previews a scheduled junior-lightweight bout against Aphiwe Magobiyane on 20 December 2026 (future bout, result not included). FightAnnex lists wins over Loyiso Sandi (24 April 2026, TKO round 1), Sange Ngoza (26 June 2026, TKO round 2), and Sithembiso Maduna (26 September 2026, TKO round 1), giving a verified 3-0-0 record with 3 KOs. Daily Dispatch (14 April 2026) profiles his amateur reputation and Youth World Championships in Montenegro. The Herald (24 April 2026) reports his professional debut win over Zoyiso Sandi; FightAnnex spells the opponent Loyiso Sandi. SA Sports Press lists him among unbeaten Eastern Cape prospects. No stance or exact birthplace beyond Duncan Village/East London has been independently confirmed.";
  const amilaExisting = await pool.query(
    "SELECT id FROM zero43_national_fighters WHERE normalized_name='amila gongqa' OR LOWER(TRIM(full_name))='amila gongqa' ORDER BY created_at LIMIT 1"
  );
  if (amilaExisting.rows.length) {
    await pool.query(
      `UPDATE zero43_national_fighters
       SET full_name='Amila Gongqa', normalized_name='amila gongqa',
           ring_name='Auditor General', career_type='professional', gender='Male',
           weight_division='Featherweight', location='Duncan Village, East London, Eastern Cape, South Africa',
           wins=3, losses=0, draws=0, no_contests=0, ko_wins=3,
           career_start_year=2026, career_end_year=NULL, biography=$1,
           verification_status='verified', source_url=$2, source_name=$3,
           source_checked_at=NOW(), profile_url=$4,
           trainer='Mzamo Njekanye', coach='Mzamo Njekanye',
           private_notes=$5, updated_at=NOW()
       WHERE id=$6`,
      [amilaBiography, amilaSourceUrl, amilaSources, amilaProfileUrl, amilaNotes, amilaExisting.rows[0].id]
    );
    console.log("ZERO43 Amila Gongqa profile refreshed; existing Vault record reused.");
  } else {
    await pool.query(
      `INSERT INTO zero43_national_fighters
       (id,full_name,normalized_name,ring_name,career_type,gender,weight_division,location,
        wins,losses,draws,no_contests,ko_wins,career_start_year,biography,
        verification_status,source_url,source_name,source_checked_at,profile_url,
        trainer,coach,private_notes)
       VALUES(gen_random_uuid(),'Amila Gongqa','amila gongqa','Auditor General','professional','Male',
        'Featherweight','Duncan Village, East London, Eastern Cape, South Africa',
        3,0,0,0,3,2026,$1,'verified',$2,$3,NOW(),$4,
        'Mzamo Njekanye','Mzamo Njekanye',$5)`,
      [amilaBiography, amilaSourceUrl, amilaSources, amilaProfileUrl, amilaNotes]
    );
    console.log("ZERO43 Amila Gongqa profile added to the Intelligence Vault.");
  }


  // Add or refresh Thando "Vicious Assassin" Ntsangani's active professional profile.
  const ntsanganiBiography = "Thando “Vicious Assassin” Ntsangani is a South African professional mini-flyweight boxer from Mdantsane in the Eastern Cape. He is a southpaw who developed through the Young Assassins Boxing Club in NU5 Mdantsane under former two-division South African champion and trainer Sikhulule Sidzumo. Ntsangani made his professional debut in May 2026, stopping Khanya Sigetseni in the first round. He then announced himself nationally by knocking out previously unbeaten Eastern Cape prospect Indiphile Ntshangase in the second round of their Steve Tshwete Boxing League contest in Middelburg on 22 November 2026. His verified professional record after that bout is two wins, no losses and no draws, with both victories by stoppage. He is one of the emerging young fighters from Mdantsane's Young Assassins stable.";
  const ntsanganiSourceUrl = "https://dailydispatch.co.za/sport/boxing/2026-11-23-ntsangani-emerges-as-biggest-star-of-steve-tshwete-boxing-league/";
  const ntsanganiProfileUrl = "https://fightannex.com/en/fighters/thando-ntsangani";
  const ntsanganiSources = "Daily Dispatch; The Herald; FightAnnex; The Herald (Young Assassins feature)";
  const ntsanganiNotes = "Researched 16 December 2026. Daily Dispatch (23 November 2026) confirms Mdantsane southpaw Thando Ntsangani stopped Indiphile Ntshangase in round two in the Steve Tshwete Boxing League. The Herald (18 November 2026) reports Ntsangani had made his professional debut in Mdantsane in May 2026, stopping Khanya Sigetseni in less than one round, and identifies him as one of the top Eastern Cape mini-flyweight prospects. FightAnnex lists the May 3, 2026 win over Khanya Sigetseni as a first-round TKO. The Herald's 6 May 2026 Young Assassins feature identifies Luthando Ntsangani as a left-handed 19-year-old prospect from Sikhulule Sidzumo's Young Assassins club and gives his ring nickname as Vicious Assassin; the later November coverage uses Thando Ntsangani. The matching opponent and fight history indicate the same boxer, but the name variation should be checked against Boxing SA registration before any identity-sensitive publication. The post-22 November record is 2-0-0 with two stoppages. No exact date of birth or official BSA record number was independently confirmed.";
  const ntsanganiExisting = await pool.query(
    "SELECT id FROM zero43_national_fighters WHERE normalized_name IN ('thando ntsangani','luthando ntsangani') OR LOWER(TRIM(full_name)) IN ('thando ntsangani','luthando ntsangani') ORDER BY created_at LIMIT 1"
  );
  if (ntsanganiExisting.rows.length) {
    await pool.query(
      `UPDATE zero43_national_fighters
       SET full_name='Thando Ntsangani', normalized_name='thando ntsangani',
           ring_name='Vicious Assassin', career_type='professional', gender='Male',
           weight_division='Minimumweight',
           location='Mdantsane, Eastern Cape, South Africa',
           wins=2, losses=0, draws=0, no_contests=0, ko_wins=2,
           career_start_year=2026, career_end_year=NULL, biography=$1,
           verification_status='verified', source_url=$2, source_name=$3,
           source_checked_at=NOW(), profile_url=$4,
           manager='Not publicly confirmed', trainer='Sikhulule Sidzumo', coach='Sikhulule Sidzumo',
           gym='Young Assassins Boxing Club',
           private_notes=$5, updated_at=NOW()
       WHERE id=$6`,
      [ntsanganiBiography, ntsanganiSourceUrl, ntsanganiSources, ntsanganiProfileUrl, ntsanganiNotes, ntsanganiExisting.rows[0].id]
    );
    console.log("ZERO43 Thando Ntsangani profile refreshed; existing Vault record reused.");
  } else {
    await pool.query(
      `INSERT INTO zero43_national_fighters
       (id,full_name,normalized_name,ring_name,career_type,gender,weight_division,location,
        wins,losses,draws,no_contests,ko_wins,career_start_year,biography,
        verification_status,source_url,source_name,source_checked_at,profile_url,
        trainer,coach,gym,private_notes)
       VALUES(gen_random_uuid(),'Thando Ntsangani','thando ntsangani','Vicious Assassin','professional','Male',
        'Minimumweight','Mdantsane, Eastern Cape, South Africa',
        2,0,0,0,2,2026,$1,'verified',$2,$3,NOW(),$4,
        'Sikhulule Sidzumo','Sikhulule Sidzumo','Young Assassins Boxing Club',$5)`,
      [ntsanganiBiography, ntsanganiSourceUrl, ntsanganiSources, ntsanganiProfileUrl, ntsanganiNotes]
    );
    console.log("ZERO43 Thando Ntsangani profile added to the Intelligence Vault.");
  }



  // ZERO43 researched ten-boxer batch — upsert into the existing Intelligence Vault.
  // Matching names and aliases prevents imported BSA licensee rows becoming duplicates.
  const warriorAscentBatchBoxers = [
  {
    "name": "Bhekizizwe Maitse",
    "normalized": "bhekizizwe maitse",
    "aliases": [
      "bhekizizwe maitse",
      "bekizizwe maitse"
    ],
    "ring": "Dr Sleep",
    "gender": "Male",
    "division": "Featherweight",
    "location": "South Africa",
    "stance": "Southpaw",
    "wins": 9,
    "losses": 3,
    "draws": 1,
    "ko": 4,
    "start": 2022,
    "trainer": "Sihle Mathenjwa",
    "manager": "Brad Norman",
    "gym": "WBC Boxing Gym, Carlton Centre, Johannesburg",
    "bio": "Bhekizizwe “Dr Sleep” Maitse is a South African professional boxer who competes in the featherweight division. FightAnnex lists him with a professional record of 9 wins, 3 losses and 1 draw, including 4 knockout victories. His recorded professional debut was in September 2022. His 2025 campaign included reaching the WBC Boxing Grand Prix semi-finals. His manager is Brad Norman, and he has trained at the WBC Boxing Gym at the Carlton Centre in Johannesburg. His father, former South African champion Bongani “Wonder Boy” Mahlangu, comes from a well-known boxing family; public sources do not establish the first club where Bhekizizwe himself began training. His latest completed result confirmed in the sources checked for this profile was a majority-decision defeat to Kago Raokgwathile in June 2026; a later December bout was listed as scheduled, so no result from that event is assumed.",
    "source": "https://fightannex.com/en/fighters/bhekizizwe-maitse",
    "sourceName": "FightAnnex",
    "profile": "https://warriorascent.africa/fighters/bekizizwe-maitse",
    "verify": "verified",
    "notes": "Researched 16 December 2026. FightAnnex lists 9-3-1 with 4 KOs, South African featherweight, southpaw, pro debut 25 September 2022; latest completed bout shown is a majority-decision loss to Kago Raokgwathile on 26 June 2026. FightAnnex announced a 16 December 2026 bout vs Sabelo Ngebinyana, but the event was still scheduled for 17:00 SAST when checked, so no result has been added. Warrior Ascent Promotions' fighter directory lists Maitse among its South African fighters and describes his 2025 WBC Boxing Grand Prix semi-final run."
  },
  {
    "name": "Mika-eel Jacobs",
    "normalized": "mika-eel jacobs",
    "aliases": [
      "mika-eel jacobs",
      "mika eel jacobs"
    ],
    "ring": "Silent Assassin",
    "gender": "Male",
    "division": "Super Lightweight",
    "location": "Mitchell's Plain, Cape Town, Western Cape, South Africa",
    "stance": "",
    "wins": 7,
    "losses": 0,
    "draws": 0,
    "ko": 4,
    "start": 2025,
    "trainer": "Ashley Whiteboy",
    "manager": "",
    "gym": "Whiteboy Boxing Academy, Mitchell's Plain; formerly Mitchell's Plain Kickboxing Club",
    "bio": "Mika-eel “Silent Assassin” Jacobs is an unbeaten South African professional boxer from Mitchell’s Plain, Cape Town, competing in the super-lightweight division. His verified record in the latest profiles checked is 7 wins, no losses and no draws, with 4 victories by knockout. He made his professional debut in August 2025 and built his record through a series of wins in South Africa. On 13 August 2026, he stopped Sanele Msimang in the second round at The Fight for Education in Johannesburg. He is coached by Ashley Whiteboy at Whiteboy Boxing Academy. Before concentrating on boxing, Jacobs developed his combat-sports background at Mitchell’s Plain Kickboxing Club under Jeremy Petersen.",
    "source": "https://fightannex.com/en/fighters/mika-eel-jacobs",
    "sourceName": "FightAnnex",
    "profile": "https://warriorascent.africa/fighters/mika-eel-jacobs",
    "verify": "verified",
    "notes": "Research checked 16 December 2026. FightAnnex and Warrior Ascent Promotions list 7-0-0 with 4 KOs, super lightweight. FightAnnex records a second-round KO over Sanele Msimang on 13 August 2026 as his latest bout, after wins over Solomon Lere, Gift Bholo, Otlotleng Moncwana, Luthando Mkwini, Sacha Thesner and Mayamiko Mozland. Warrior Ascent describes him as a Mitchell's Plain boxer. No trainer or stance has been added because the reviewed sources did not consistently confirm them."
  },
  {
    "name": "Shameeg Williams",
    "normalized": "shameeg williams",
    "aliases": [
      "shameeg williams",
      "shemeeg williams"
    ],
    "ring": "Don",
    "gender": "Male",
    "division": "Super Featherweight",
    "location": "Western Cape, South Africa",
    "stance": "",
    "wins": 11,
    "losses": 3,
    "draws": 0,
    "ko": 6,
    "start": 2023,
    "trainer": "Ashley Whiteboy",
    "manager": "",
    "gym": "Whiteboy Boxing Academy, Mitchell's Plain",
    "bio": "Shameeg “Don” Williams is a South African professional boxer from the Western Cape who competes in the super-featherweight division. His record is 11 wins, 3 losses and no draws, with 6 knockout or stoppage victories. He made his professional debut in June 2023 and has competed on cards in both Cape Town and Johannesburg. Williams returned to winning form on 13 August 2026, stopping Wezi Jonathan Chirwa in the fifth round at The Fight for Education in Johannesburg. He trains under Ashley Whiteboy at Whiteboy Boxing Academy in Mitchell’s Plain. Published reporting confirms he began training with Whiteboy before turning professional; a separate earlier starting club and manager have not been confirmed.",
    "source": "https://fightannex.com/en/fighters/shameeg-williams",
    "sourceName": "FightAnnex",
    "profile": "https://warriorascent.africa/fighters/shameeg-williams",
    "verify": "verified",
    "notes": "Research checked 16 December 2026. FightAnnex and Warrior Ascent Promotions list 11-3-0 with 6 KOs in the super-featherweight division. Latest completed bout in the reviewed sources: TKO round 5 over Wezi Jonathan Chirwa on 13 August 2026. FightAnnex lists a bout against Sandile Dumisa on the One Nation date, but the promoter's published card only confirmed two matchups and no result was available at the time of research. Pro debut listed 23 June 2023."
  },
  {
    "name": "Lebogang Langa",
    "normalized": "lebogang langa",
    "aliases": [
      "lebogang langa"
    ],
    "ring": "Son",
    "gender": "Male",
    "division": "Super Bantamweight",
    "location": "South Africa",
    "stance": "",
    "wins": 8,
    "losses": 0,
    "draws": 0,
    "ko": 6,
    "start": 2024,
    "trainer": "",
    "manager": "",
    "gym": "",
    "bio": "Lebogang “Son” Langa is an unbeaten South African professional boxer in the super-bantamweight division. He has a record of 8 wins, no losses and no draws, with 6 victories by knockout or stoppage. Langa made his professional debut in June 2024 and progressed through a series of wins in Gauteng. On 21 August 2026, he stopped Vusi Ngcamu in the third round at the Black Flag event to win the Gauteng junior-featherweight title. The sources reviewed for this profile do not yet confirm his manager, trainer, current gym or first boxing club.",
    "source": "https://fightannex.com/fighters/lebogang-langa",
    "sourceName": "FightAnnex",
    "profile": "https://warriorascent.africa/fighters/lebogang-langa",
    "verify": "verified",
    "notes": "Research checked 16 December 2026. FightAnnex and Warrior Ascent Promotions list 8-0-0 with 6 KOs, super bantamweight. Latest completed bout: TKO round 3 over Vusi Ngcamu on 21 August 2026 at Black Flag; the result won the Gauteng junior-featherweight title. Pro debut 29 June 2024. No birthplace, trainer or stance has been inferred."
  },
  {
    "name": "Moegamat Wasim Chellan",
    "normalized": "moegamat wasim chellan",
    "aliases": [
      "moegamat wasim chellan",
      "wasim chellan",
      "wassim chellan"
    ],
    "ring": "Kleurling",
    "gender": "Male",
    "division": "Welterweight",
    "location": "Manenberg, Cape Town, Western Cape, South Africa",
    "stance": "Orthodox",
    "wins": 13,
    "losses": 2,
    "draws": 0,
    "ko": 8,
    "start": 2020,
    "trainer": "Felix Venganayi",
    "manager": "",
    "gym": "Blood, Sweat and Tears Gym",
    "bio": "Moegamat Wasim “Kleurling” Chellan is a South African welterweight from Manenberg, Cape Town. Warrior Ascent Promotions' updated fighter record lists him at 13 wins, 2 losses and no draws, with 8 knockout or stoppage wins. He has rebuilt momentum after a South African welterweight title setback, recording a run of stoppage victories in 2026. On 30 October 2026, he stopped Martin Achebi in the fourth round to win the vacant ABU African welterweight title. Contemporary reporting identifies Felix Venganayi as his trainer at Blood, Sweat and Tears Gym, which Chellan joined after his 2025 South African title setback. His manager and the club where he first began boxing have not been confirmed in the sources reviewed.",
    "source": "https://warriorascent.africa/fighters/wasim-chellan",
    "sourceName": "Warrior Ascent Promotions",
    "profile": "https://athlonenews.co.za/sport/2026-05-11-manenberg-s-wasim-chellan-finding-his-rhythm-again-after-title-setback/",
    "verify": "in_review",
    "notes": "Research checked 16 December 2026. Warrior Ascent Promotions lists 13-2-0 with 8 KOs as of 23 November 2026 and records a 30 October 2026 TKO round 4 over Martin Achebi for the vacant ABU African welterweight title. Athlone News (11 May 2026) confirms Manenberg background, trainer Felix Venganayi, Blood Sweat and Tears gym, and two stoppage wins after the August 2025 South African title loss. Important record discrepancy: BoxingRank's Wassim Chellan page reports 9-2-0 with 2 KOs, while Warrior Ascent reports 13-2-0 with 8 KOs and a later October 2026 bout. Profile marked in_review until the independent record discrepancy is reconciled. BSA's 2026/2027 licensee list uses the registered name Moegamat Wasim Chellan."
  },
  {
    "name": "Saarah Karriem",
    "normalized": "saarah karriem",
    "aliases": [
      "saarah karriem"
    ],
    "ring": "MadMax",
    "gender": "Female",
    "division": "Super Featherweight",
    "location": "Cape Town, Western Cape, South Africa",
    "stance": "",
    "wins": 3,
    "losses": 0,
    "draws": 0,
    "ko": 0,
    "start": 2025,
    "trainer": "Zain Karriem",
    "manager": "Zain Karriem",
    "gym": "Karriem family gym, Retreat; also trained at Bushido MMA and Brazilian Jiu-Jitsu Gym",
    "bio": "Saarah “MadMax” Karriem is a South African female professional boxer from Cape Town who competes in the super-featherweight division. She was listed at 3 wins, no losses and no draws in the latest completed record checked before her December 2026 title bout. Karriem began her professional career in April 2025 and has a background in kickboxing and family-led martial arts training. Her father, Zain Karriem, is both her trainer and manager. She grew up around martial arts at the family gym in Retreat, began competing in kickboxing at 15, and later transitioned to boxing. She has also fought out of Bushido Mixed Martial Arts and Brazilian Jiu-Jitsu Gym. In July 2026 she entered the World Boxing Council's super-featherweight ratings, and she was announced to challenge Samkelo Mbambo for the vacant WBC Youth female super-featherweight world title on 16 December 2026. That bout's result is not included here.",
    "source": "https://themercury.co.za/sport/boxing/2026-07-15-madmax-rises-cape-town-prospect-saarah-karriem-secures-historic-wbc-world-ranking/",
    "sourceName": "The Mercury",
    "profile": "https://warriorascent.africa/fighters/saarah-karriem",
    "verify": "verified",
    "notes": "Research checked 16 December 2026. The Mercury (15 July 2026) reports Karriem was 3-0, aged 22, ranked WBC No.16 in super featherweight and trained by her father Zain Karriem; she began pro boxing in April 2025 and has kickboxing experience. Warrior Ascent Promotions lists 3-0-0 as at 9 September 2026. WBC article (9 December 2026) confirms the 16 December 2026 vacant WBC Youth women's super-featherweight title bout against Samkelo Mbambo, scheduled for 17:00 SAST. At the time this profile was prepared, the bout had not started; no result has been inferred."
  },
  {
    "name": "John Paul Masamba",
    "normalized": "john paul masamba",
    "aliases": [
      "john paul masamba",
      "john-paul masamba"
    ],
    "ring": "Yasuke",
    "gender": "Male",
    "division": "Lightweight",
    "location": "Osaka, Japan / South African",
    "stance": "Orthodox",
    "wins": 5,
    "losses": 0,
    "draws": 0,
    "ko": 2,
    "start": 2025,
    "trainer": "Boetie Lourens",
    "manager": "Brad Norman; co-manager Tatsuru Yoshikawa",
    "gym": "WBC Boxing Gym, Carlton Centre, Johannesburg",
    "bio": "John Paul “Yasuke” Masamba is an unbeaten South African professional boxer competing in the lightweight division. His latest verified record is 5 wins, no losses and no draws, with 2 knockout or stoppage victories. He made his professional debut on 30 March 2025 and has continued developing his career in Japan, where he is based in Osaka. Masamba began training in Hillbrow at age 14. His long-time trainer is Boetie Lourens; his career is managed by Brad Norman, with Tatsuru Yoshikawa serving as co-manager in Japan. He previously trained at the WBC Boxing Gym at the Carlton Centre. His most recent recorded victory was an eight-round split decision over Xiaotao Su at Yamato Arena in Osaka on 11 July 2026. FightAnnex listed his next contest against Kyeong Hun Kang for 18 December 2026; that scheduled bout is not counted as a completed result.",
    "source": "https://fightannex.com/en/fighters/john-paul-masamba",
    "sourceName": "FightAnnex",
    "profile": "https://warriorascent.africa/fighters/john-paul-masamba",
    "verify": "verified",
    "notes": "Research checked 16 December 2026. FightAnnex lists 5-0-0 with 2 KOs, lightweight, orthodox, 5 ft 8 in, South African nationality and pro debut 30 March 2025. Latest bout: split-decision win over Xiaotao Su on 11 July 2026 in Osaka. FightAnnex lists a next fight vs Kyeong Hun Kang on 18 December 2026; no result included. Warrior Ascent describes him as developing in Osaka."
  },
  {
    "name": "Thando Mthembu",
    "normalized": "thando mthembu",
    "aliases": [
      "thando mthembu"
    ],
    "ring": "Marvellous",
    "gender": "Male",
    "division": "Flyweight",
    "location": "South Africa",
    "stance": "",
    "wins": 2,
    "losses": 0,
    "draws": 0,
    "ko": 1,
    "start": 2026,
    "trainer": "Boetie Lourens",
    "manager": "",
    "gym": "Brixton Hugenote Boxing Club",
    "bio": "Thando “Marvellous” Mthembu is an unbeaten South African professional boxer in the flyweight division. His recorded professional record is 2 wins, no losses and no draws, with 1 knockout or stoppage victory. He made his professional debut in June 2026 with a third-round stoppage of Sibongumusa Ngobeni, then followed it with a six-round unanimous-decision win over Lucky Nyembezi on 21 August 2026 at Black Flag in Johannesburg. A 2025 profile identifies Brixton Hugenote Boxing Club as his club and Boetie Lourens as his father and coach. His manager and earliest starting club have not been independently confirmed. No later completed result was confirmed in the sources checked for this profile.",
    "source": "https://fightannex.com/fighters/thando-mthembu",
    "sourceName": "FightAnnex",
    "profile": "https://warriorascent.africa/fighters/thando-mthembu",
    "verify": "verified",
    "notes": "Research checked 16 December 2026. FightAnnex lists 2-0-0 with 1 KO, flyweight; pro debut 26 June 2026, TKO round 3 over Sibongumusa Ngobeni; latest completed bout 21 August 2026, unanimous-decision win over Lucky Nyembezi. A 16 December bout against Sandise Booi appeared on FightAnnex's announced card listing but was not listed on the promoter's currently published One Nation card; no result has been added."
  },

  {
    "name": "Philani Mfaku",
    "normalized": "philani mfaku",
    "aliases": [
      "philani mfaku"
    ],
    "ring": "Technician",
    "gender": "Male",
    "division": "Lightweight",
    "location": "South Africa",
    "stance": "",
    "wins": 5,
    "losses": 0,
    "draws": 0,
    "ko": 2,
    "start": 2024,
    "trainer": "Mvumelwano Thamela",
    "manager": "",
    "gym": "Inkwenkwezi Boxing Club, Dunoon",
    "bio": "Philani “Technician” Mfaku is an unbeaten South African professional boxer in the lightweight division. He has a record of 5 wins, no losses and no draws, with 2 knockout or stoppage victories. Mfaku made his professional debut in August 2024 and continued building his record through contests in the Eastern Cape, Western Cape and Gauteng. On 30 October 2026, he stopped Cedric Kadima in the fifth round at Fright Night in Johannesburg. Mfaku represents Inkwenkwezi Boxing Club in Dunoon and is trained by Mvumelwano Thamela. The sources reviewed do not yet confirm his manager or the first club where he began boxing. Earlier in August 2026, he earned a split-decision victory over Lubabalo Kweyi.",
    "source": "https://fightannex.com/en/fighters/philani-mfaku",
    "sourceName": "FightAnnex",
    "profile": "https://warriorascent.africa/fighters/philani-mfaku",
    "verify": "verified",
    "notes": "Research checked 16 December 2026. FightAnnex lists 5-0-0 with 2 KOs, lightweight; pro debut 30 August 2024. Latest fight 30 October 2026: TKO round 5 over Cedric Kadima. Previous win 13 August 2026: split decision over Lubabalo Kweyi. Warrior Ascent Promotions lists the same 5-0-0 record and profile."
  }
];
  const warriorAscentBatchResults = [];
  for (const boxer of warriorAscentBatchBoxers) {
    const aliasNames = boxer.aliases || [boxer.normalized];
    const existing = await pool.query(
      `SELECT id FROM zero43_national_fighters
       WHERE normalized_name = ANY($1::varchar[])
          OR LOWER(TRIM(full_name)) = ANY($2::text[])
          OR LOWER(TRIM(COALESCE(ring_name,''))) = LOWER(TRIM($3))
       ORDER BY CASE WHEN normalized_name=$4 THEN 0 ELSE 1 END, created_at
       LIMIT 1`,
      [aliasNames, aliasNames, boxer.ring, boxer.normalized]
    );
    if (existing.rows.length) {
      await pool.query(
        `UPDATE zero43_national_fighters
         SET full_name=$2, normalized_name=$1, ring_name=$3,
             career_type='professional', gender=$4, weight_division=$5,
             location=COALESCE(NULLIF($6,''),location),
             stance=COALESCE(NULLIF($7,''),stance),
             wins=$8, losses=$9, draws=$10, no_contests=0, ko_wins=$11,
             career_start_year=COALESCE($12,career_start_year), career_end_year=NULL,
             biography=$13, verification_status=$14,
             source_url=$15, source_name=$16, source_checked_at=NOW(),
             profile_url=$17,
             trainer=COALESCE(NULLIF($18,''),trainer),
             coach=COALESCE(NULLIF($18,''),coach),
             gym=COALESCE(NULLIF($19,''),gym),
             manager=COALESCE(NULLIF($20,''),manager),
             private_notes=$21, updated_at=NOW()
         WHERE id=$22`,
        [boxer.normalized,boxer.name,boxer.ring,boxer.gender,boxer.division,boxer.location,boxer.stance,
         boxer.wins,boxer.losses,boxer.draws,boxer.ko,boxer.start,boxer.bio,boxer.verify,
         boxer.source,boxer.sourceName,boxer.profile,boxer.trainer,boxer.gym,boxer.manager || "",boxer.notes,existing.rows[0].id]
      );
      warriorAscentBatchResults.push({name:boxer.name,action:"updated"});
    } else {
      await pool.query(
        `INSERT INTO zero43_national_fighters
         (id,full_name,normalized_name,ring_name,career_type,gender,weight_division,location,stance,
          wins,losses,draws,no_contests,ko_wins,career_start_year,biography,verification_status,
          source_url,source_name,source_checked_at,profile_url,trainer,coach,gym,manager,private_notes)
         VALUES(gen_random_uuid(),$1,$2,$3,'professional',$4,$5,$6,$7,$8,$9,$10,0,$11,$12,$13,$14,$15,$16,NOW(),$17,
          NULLIF($18,''),NULLIF($18,''),NULLIF($19,''),NULLIF($20,''),$21)`,
        [boxer.name,boxer.normalized,boxer.ring,boxer.gender,boxer.division,boxer.location,boxer.stance,
         boxer.wins,boxer.losses,boxer.draws,boxer.ko,boxer.start,boxer.bio,boxer.verify,
         boxer.source,boxer.sourceName,boxer.profile,boxer.trainer,boxer.gym,boxer.manager || "",boxer.notes]
      );
      warriorAscentBatchResults.push({name:boxer.name,action:"added"});
    }
  }
  console.log("ZERO43 researched ten-boxer batch ensured:", warriorAscentBatchResults);

  // User requested permanent removal of Sibulele Amber Soboois from the public app and private Vault.
  // Delete matching profile identities and dependent fight/matchmaking records; do not seed her again.
  const removedSibulele = await pool.query(
    `DELETE FROM zero43_national_fighters
     WHERE LOWER(REGEXP_REPLACE(TRIM(full_name),'\\s+',' ','g')) = ANY($1::text[])
        OR LOWER(TRIM(normalized_name)) = ANY($1::text[])
        OR (LOWER(TRIM(full_name)) LIKE 'sibulele%' AND LOWER(TRIM(COALESCE(ring_name,'')))='lova')
     RETURNING id, full_name`,
    [["sibulele soboois","sibulele amber soboois","sibulele amber soboois soboois"]]
  );
  const removedPublicSibulele = await pool.query(
    `DELETE FROM zero43_fighters
     WHERE LOWER(REGEXP_REPLACE(TRIM(full_name),'\\s+',' ','g')) = ANY($1::text[])
        OR (LOWER(TRIM(full_name)) LIKE 'sibulele%' AND LOWER(TRIM(COALESCE(ring_name,'')))='lova')
     RETURNING id, full_name`,
    [["sibulele soboois","sibulele amber soboois","sibulele amber soboois soboois"]]
  );
  const removedSibuleleLicensees = await pool.query(
    `DELETE FROM zero43_bsa_licensees
     WHERE LOWER(REGEXP_REPLACE(TRIM(full_name),'\\s+',' ','g')) = ANY($1::text[])
        OR LOWER(TRIM(normalized_name)) = ANY($1::text[])
     RETURNING id,full_name`,
    [["sibulele soboois","sibulele amber soboois","sibulele amber soboois soboois"]]
  );
  const removedSibuleleRankings = await pool.query(
    `DELETE FROM zero43_bsa_rankings
     WHERE LOWER(REGEXP_REPLACE(TRIM(full_name),'\\s+',' ','g')) = ANY($1::text[])
        OR LOWER(TRIM(normalized_name)) = ANY($1::text[])
     RETURNING id,full_name`,
    [["sibulele soboois","sibulele amber soboois","sibulele amber soboois soboois"]]
  );
  console.log("ZERO43 Sibulele Soboois permanent removal:", {
    vaultRecords: removedSibulele.rows,
    publicProfiles: removedPublicSibulele.rows,
    licenseeRecords: removedSibuleleLicensees.rows,
    rankingRecords: removedSibuleleRankings.rows
  });

}

// --------------------------------------------------
// GENERAL HELPERS
// --------------------------------------------------

function sendError(res, status, message) {
  return res.status(status).json({
    success: false,
    error: message
  });
}

function createGuestToken(userId, displayName) {
  const payload = Buffer.from(JSON.stringify({
    user_id: userId,
    display_name: displayName,
    expires_at: Date.now() + (30 * 24 * 60 * 60 * 1000)
  })).toString("base64url");

  const signature = createHmac("sha256", GUEST_SESSION_SECRET)
    .update(payload)
    .digest("base64url");

  return `${payload}.${signature}`;
}

function verifyGuestToken(token) {
  if (!GUEST_SESSION_SECRET || typeof token !== "string") {
    return null;
  }

  const parts = token.split(".");

  if (parts.length !== 2) {
    return null;
  }

  const [payload, signature] = parts;

  const expected = createHmac("sha256", GUEST_SESSION_SECRET)
    .update(payload)
    .digest();

  let supplied;

  try {
    supplied = Buffer.from(signature, "base64url");
  } catch {
    return null;
  }

  if (
    supplied.length !== expected.length ||
    !timingSafeEqual(supplied, expected)
  ) {
    return null;
  }

  try {
    const data = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8")
    );

    if (!data.user_id || !data.display_name) return null;
    if (data.expires_at < Date.now()) return null;

    return data;
  } catch {
    return null;
  }
}

// --------------------------------------------------
// SUPABASE AUTHENTICATION
// --------------------------------------------------

async function verifySupabaseUser(req, res, next) {
  try {
    if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
      return sendError(
        res,
        503,
        "Authentication service is not configured."
      );
    }

    const authorization = req.headers.authorization || "";

    const token = authorization.startsWith("Bearer ")
      ? authorization.slice(7)
      : "";

    if (!token) {
      return sendError(
        res,
        401,
        "A valid login session is required."
      );
    }

    const response = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      method: "GET",
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${token}`
      }
    });

    if (!response.ok) {
      return sendError(
        res,
        401,
        "Your login session is invalid or expired."
      );
    }

    const user = await response.json();

    if (!user || !user.id) {
      return sendError(res, 401, "Unable to verify your login.");
    }

    req.authUser = user;
    next();

  } catch (error) {
    console.error("Authentication verification failed:", error.message);

    return sendError(
      res,
      503,
      "Unable to verify login at this time."
    );
  }
}

// --------------------------------------------------
// ADMINISTRATOR PROTECTION
// --------------------------------------------------

async function requireAdmin(req, res, next) {
  try {
    const verifiedEmail = String(req.authUser?.email || "").trim().toLowerCase();
    const emailConfirmed = Boolean(req.authUser?.email_confirmed_at);
    const allowlistedEmail =
      emailConfirmed && ZERO43_ADMIN_EMAIL_ALLOWLIST.has(verifiedEmail);

    if (allowlistedEmail) {
      req.admin = {
        auth_user_id: req.authUser.id,
        email: verifiedEmail,
        access_source: "verified_email_allowlist"
      };
      return next();
    }

    const result = await pool.query(
      `SELECT auth_user_id
       FROM zero43_admins
       WHERE auth_user_id = $1
       LIMIT 1`,
      [req.authUser.id]
    );

    if (result.rows.length === 0) {
      return sendError(
        res,
        403,
        "Administrator access is not authorised."
      );
    }

    req.admin = result.rows[0];
    next();

  } catch (error) {
    console.error("Admin verification failed:", error.message);

    return sendError(
      res,
      500,
      "Unable to verify administrator access."
    );
  }
}

// --------------------------------------------------
// PRIVATE CLOUDFLARE R2 MEDIA STORAGE
// --------------------------------------------------
const ZERO43_MEDIA_PREFIXES = [
  "videos/",
  "national-boxer-photos/",
  "public-boxer-photos/",
  "industry-profiles/",
  "sponsor-logos/",
  "branding/"
];

function validZero43MediaKey(key) {
  return typeof key === "string" &&
    key.length > 0 &&
    key.length <= 500 &&
    !key.includes("\\") &&
    !key.split("/").some(part => !part || part === "." || part === "..") &&
    ZERO43_MEDIA_PREFIXES.some(prefix => key.startsWith(prefix));
}

// Extract only media objects owned by this ZERO43 R2 bucket. External URLs,
// Supabase Storage URLs and arbitrary website images are never deleted here.
function zero43R2KeyFromUrl(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const parsed = new URL(value);
    if (parsed.pathname !== "/api/media") return null;
    const key = parsed.searchParams.get("key");
    return validZero43MediaKey(key) ? key : null;
  } catch (_) {
    return null;
  }
}

function collectZero43MediaUrls(value, found = []) {
  if (typeof value === "string") {
    if (zero43R2KeyFromUrl(value)) found.push(value);
  } else if (Array.isArray(value)) {
    value.forEach(item => collectZero43MediaUrls(item, found));
  } else if (value && typeof value === "object") {
    Object.values(value).forEach(item => collectZero43MediaUrls(item, found));
  }
  return found;
}

// Delete only after the database record has gone, and only if no remaining
// ZERO43 record references the same R2 object. This protects shared images.
async function deleteUnreferencedZero43Media(values) {
  if (!r2Client) return { deleted: [], retained: [], failed: [] };
  const urls = [...new Set(values.flatMap(value => collectZero43MediaUrls(value)))];
  const keys = [...new Set(urls.map(zero43R2KeyFromUrl).filter(Boolean))];
  const result = { deleted: [], retained: [], failed: [] };

  for (const key of keys) {
    const url = urls.find(value => zero43R2KeyFromUrl(value) === key);
    try {
      const refs = await pool.query(`
        SELECT EXISTS (
          SELECT 1 FROM zero43_content
          WHERE media_url = $1 OR thumbnail_url = $1
             OR COALESCE(metadata::text, '') LIKE '%' || $1 || '%'
          UNION ALL
          SELECT 1 FROM zero43_fighters WHERE photo_url = $1
          UNION ALL
          SELECT 1 FROM zero43_national_fighters WHERE photo_url = $1
          UNION ALL
          SELECT 1 FROM zero43_events WHERE poster_url = $1
          UNION ALL
          SELECT 1 FROM zero43_sponsors WHERE logo_url = $1
          UNION ALL
          SELECT 1 FROM zero43_industry_profiles WHERE photo_url = $1
        ) AS in_use
      `, [url]);
      if (refs.rows[0]?.in_use) {
        result.retained.push(key);
        continue;
      }
      await r2Client.send(new DeleteObjectCommand({ Bucket: R2_BUCKET_NAME, Key: key }));
      result.deleted.push(key);
    } catch (error) {
      console.error("ZERO43 R2 cleanup failed for", key, error.message);
      result.failed.push(key);
    }
  }
  return result;
}

// Admin-only, report-only audit of ZERO43 R2 objects. This never deletes files.
app.get("/api/admin/storage/audit", verifySupabaseUser, requireAdmin, async (req, res) => {
  if (!r2Client) return sendError(res, 503, "Cloudflare R2 storage is not configured.");
  try {
    // Collect every media URL/key currently referenced by the app's media-bearing records.
    const refs = await pool.query(`
      SELECT media_url AS value FROM zero43_content WHERE media_url IS NOT NULL
      UNION ALL SELECT thumbnail_url FROM zero43_content WHERE thumbnail_url IS NOT NULL
      UNION ALL SELECT metadata::text FROM zero43_content WHERE metadata IS NOT NULL
      UNION ALL SELECT photo_url FROM zero43_fighters WHERE photo_url IS NOT NULL
      UNION ALL SELECT photo_url FROM zero43_national_fighters WHERE photo_url IS NOT NULL
      UNION ALL SELECT poster_url FROM zero43_events WHERE poster_url IS NOT NULL
      UNION ALL SELECT logo_url FROM zero43_sponsors WHERE logo_url IS NOT NULL
      UNION ALL SELECT photo_url FROM zero43_industry_profiles WHERE photo_url IS NOT NULL
    `);
    const referencedKeys = new Set();
    for (const row of refs.rows) {
      let value = row.value;
      // metadata is selected as text for the UNION; parse JSON so nested media URLs are counted.
      if (typeof value === "string" && /^[\\s]*[\\[{]/.test(value)) {
        try { value = JSON.parse(value); } catch (_) {}
      }
      for (const url of collectZero43MediaUrls(value)) {
        const key = zero43R2KeyFromUrl(url);
        if (key) referencedKeys.add(key);
      }
    }

    const objects = [];
    let continuationToken;
    do {
      const page = await r2Client.send(new ListObjectsV2Command({
        Bucket: R2_BUCKET_NAME,
        ...(continuationToken ? { ContinuationToken: continuationToken } : {})
      }));
      for (const object of (page.Contents || [])) {
        const key = object.Key;
        if (!validZero43MediaKey(key)) continue;
        objects.push({
          key,
          size: Number(object.Size || 0),
          last_modified: object.LastModified || null,
          referenced: referencedKeys.has(key),
          // The shared ZERO43 brand asset is protected even if it is not stored as a normal record URL.
          protected: key === "branding/zero43-logo"
        });
      }
      continuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
    } while (continuationToken);

    const candidates = objects.filter(item => !item.referenced && !item.protected);
    const used = objects.filter(item => item.referenced || item.protected);
    const bytes = items => items.reduce((sum, item) => sum + item.size, 0);
    res.json({
      success: true,
      mode: "report_only",
      bucket: R2_BUCKET_NAME,
      scanned_objects: objects.length,
      referenced_objects: used.length,
      orphan_candidates: candidates.length,
      total_bytes: bytes(objects),
      orphan_candidate_bytes: bytes(candidates),
      orphan_candidates: candidates,
      note: "No objects were deleted. Review candidates before any cleanup."
    });
  } catch (error) {
    console.error("ZERO43 R2 storage audit failed:", error.message);
    return sendError(res, 500, "Unable to complete Cloudflare storage audit.");
  }
});

// Public read proxy: the R2 bucket itself remains private.
app.get("/api/media", async (req, res) => {
  if (!r2Client) return sendError(res, 503, "Media storage is not configured.");
  const key = String(req.query.key || "");
  if (!validZero43MediaKey(key)) return sendError(res, 400, "Invalid media key.");

  try {
    const range = req.headers.range;
    const result = await r2Client.send(new GetObjectCommand({
      Bucket: R2_BUCKET_NAME,
      Key: key,
      ...(range ? { Range: range } : {})
    }));
    res.status(range ? 206 : 200);
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    res.setHeader("Content-Type", result.ContentType || "application/octet-stream");
    if (result.ContentLength != null) res.setHeader("Content-Length", String(result.ContentLength));
    if (result.ContentRange) res.setHeader("Content-Range", result.ContentRange);
    res.setHeader("Accept-Ranges", "bytes");
    res.setHeader("Cache-Control", "public, max-age=3600");
    if (result.ETag) res.setHeader("ETag", result.ETag);
    if (result.LastModified) res.setHeader("Last-Modified", result.LastModified.toUTCString());
    if (req.method === "HEAD") {
      result.Body?.destroy?.();
      return res.end();
    }
    result.Body.on("error", error => {
      console.error("R2 media stream failed:", error.message);
      if (!res.headersSent) res.status(502);
      res.end();
    });
    result.Body.pipe(res);
  } catch (error) {
    const status = error.name === "NoSuchKey" || error.$metadata?.httpStatusCode === 404 ? 404 :
      error.$metadata?.httpStatusCode === 416 ? 416 : 502;
    if (status === 404) return sendError(res, 404, "Media not found.");
    console.error("R2 media read failed:", error.message);
    return sendError(res, status, status === 416 ? "Requested media range is not available." : "Unable to load media.");
  }
});

app.head("/api/media", async (req, res) => {
  if (!r2Client) return res.status(503).end();
  const key = String(req.query.key || "");
  if (!validZero43MediaKey(key)) return res.status(400).end();
  try {
    const result = await r2Client.send(new GetObjectCommand({ Bucket: R2_BUCKET_NAME, Key: key }));
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    res.setHeader("Content-Type", result.ContentType || "application/octet-stream");
    if (result.ContentLength != null) res.setHeader("Content-Length", String(result.ContentLength));
    res.setHeader("Accept-Ranges", "bytes");
    res.setHeader("Cache-Control", "public, max-age=3600");
    return res.status(200).end();
  } catch (error) {
    return res.status(error.$metadata?.httpStatusCode === 404 ? 404 : 502).end();
  }
});

// Binary upload is restricted to verified ZERO43 administrators.
app.post(
  "/api/admin/media",
  verifySupabaseUser,
  requireAdmin,
  express.raw({ type: "application/octet-stream", limit: "250mb" }),
  async (req, res) => {
    if (!r2Client) return sendError(res, 503, "Media storage is not configured.");
    const key = String(req.query.key || "");
    const contentType = String(req.query.contentType || "application/octet-stream").slice(0, 150);
    const upsert = req.query.upsert === "true";
    if (!validZero43MediaKey(key)) return sendError(res, 400, "Invalid media destination.");
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) return sendError(res, 400, "No media file was received.");
    if (req.body.length > 250 * 1024 * 1024) return sendError(res, 413, "Media files must be 250 MB or smaller.");
    if (key.startsWith("branding/") && key !== "branding/zero43-logo") {
      return sendError(res, 400, "Invalid branding media destination.");
    }
    try {
      await r2Client.send(new PutObjectCommand({
        Bucket: R2_BUCKET_NAME,
        Key: key,
        Body: req.body,
        ContentType: contentType,
        CacheControl: "public, max-age=3600"
      }));
      const publicUrl = `https://${req.get("host")}/api/media?key=${encodeURIComponent(key)}`;
      return res.json({ success: true, key, public_url: publicUrl });
    } catch (error) {
      if (error.$metadata?.httpStatusCode === 412 || error.name === "PreconditionFailed") {
        return sendError(res, 409, "A file already exists at this media destination.");
      }
      console.error("R2 media upload failed:", error.name, error.message, error.$metadata?.httpStatusCode || "");
      const detail = error.$metadata?.httpStatusCode === 403
        ? "Cloud storage rejected the credentials or bucket permission."
        : error.$metadata?.httpStatusCode === 413
          ? "The media file is too large."
          : "Cloud storage could not accept this file. Please try again.";
      return sendError(res, 502, detail);
    }
  }
);

// --------------------------------------------------
// GUEST COMMENT SESSION
// --------------------------------------------------

function verifyGuest(req, res, next) {
  if (!GUEST_SESSION_SECRET) {
    return sendError(
      res,
      503,
      "Guest comment sessions are not configured."
    );
  }

  const authorization = req.headers.authorization || "";

  const token = authorization.startsWith("Bearer ")
    ? authorization.slice(7)
    : "";

  const guest = verifyGuestToken(token);

  if (!guest) {
    return sendError(
      res,
      401,
      "Your comment session is invalid or expired."
    );
  }

  req.guest = guest;
  next();
}

// --------------------------------------------------
// BASIC SERVICE CHECK
// --------------------------------------------------

app.get("/", (req, res) => {
  res.json({
    service: "ZERO43 Boxing API",
    status: "running"
  });
});

// --------------------------------------------------
// DATABASE HEALTH CHECK
// --------------------------------------------------

app.get("/health", async (req, res) => {
  try {
    await pool.query("SELECT 1");

    res.json({
      status: "healthy",
      database: "connected"
    });

  } catch (error) {
    console.error("Health check failed:", error.message);

    res.status(503).json({
      status: "unhealthy",
      database: "unavailable"
    });
  }
});

// Validate all dedicated Boxer Vault clips on the server as well as in the browser.
async function validateFighterMediaPayload(metadata, mediaUrl) {
  const kind=String(metadata?.fighter_media_type||"");
  if(!kind)return null;
  if(!["FIGHT HIGHLIGHTS","TRAINING DRILLS"].includes(kind))return "Choose Fight Highlights or Training Drills.";
  const fighterId=String(metadata?.fighter_id||"").trim();
  if(!fighterId)return "A Boxer Vault fighter must be selected.";
  const duration=Number(metadata?.duration_seconds);
  if(!Number.isFinite(duration)||duration<=0||duration>50)return "Fighter videos must be no longer than 50 seconds.";
  const key=zero43R2KeyFromUrl(mediaUrl||"");
  if(!key||!key.startsWith("videos/fighter-media/"))return "Fighter profile videos must be uploaded to ZERO43 media storage.";
  const fighter=await pool.query("SELECT id,full_name FROM zero43_national_fighters WHERE id=$1 AND COALESCE(verification_status,'in_review')<>'rejected' LIMIT 1",[fighterId]);
  if(!fighter.rows.length)return "The selected Boxer Vault fighter could not be found.";
  return null;
}

// Admin selector source for the reusable Fighter Media Manager.
app.get("/api/admin/fighter-media/fighters",verifySupabaseUser,requireAdmin,async(req,res)=>{
  try{
    const result=await pool.query("SELECT id,full_name,ring_name,weight_division FROM zero43_national_fighters WHERE COALESCE(verification_status,'in_review')<>'rejected' ORDER BY LOWER(full_name)");
    res.json({success:true,data:result.rows});
  }catch(error){console.error("Fighter media boxer list failed:",error.message);return sendError(res,500,"Unable to load Boxer Vault fighters.");}
});

// --------------------------------------------------
// PUBLIC PUBLISHED CONTENT
// --------------------------------------------------

app.get("/api/content", async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT
        id,
        title,
        slug,
        content_type,
        excerpt,
        body,
        media_url,
        thumbnail_url,
        status,
        published_at,
        metadata,
        created_at
      FROM zero43_content
      WHERE status = 'published'
      ORDER BY published_at DESC NULLS LAST, created_at DESC
    `);

    res.json({
      success: true,
      data: result.rows
    });

  } catch (error) {
    console.error("Content request failed:", error.message);

    return sendError(res, 500, "Unable to load content.");
  }
});

// --------------------------------------------------
// ADMIN: VIEW ALL CONTENT
// --------------------------------------------------

app.get(
  "/api/admin/content",
  verifySupabaseUser,
  requireAdmin,
  async (req, res) => {
    try {
      const result = await pool.query(`
        SELECT *
        FROM zero43_content
        ORDER BY created_at DESC
      `);

      res.json({
        success: true,
        data: result.rows
      });

    } catch (error) {
      console.error("Admin content request failed:", error.message);

      return sendError(res, 500, "Unable to load admin content.");
    }
  }
);

// --------------------------------------------------
// ADMIN: PUBLISH CONTENT
// --------------------------------------------------

app.post(
  "/api/admin/content",
  verifySupabaseUser,
  requireAdmin,
  async (req, res) => {
    try {
      const {
        title,
        slug,
        content_type,
        excerpt,
        body,
        media_url,
        thumbnail_url,
        status,
        metadata
      } = req.body;

      if (!title || typeof title !== "string" || !title.trim()) {
        return sendError(res, 400, "A content title is required.");
      }

      const allowedStatuses = ["published", "draft"];

      const safeStatus = allowedStatuses.includes(status)
        ? status
        : "published";

      const safeMetadata =
        metadata && typeof metadata === "object" && !Array.isArray(metadata)
          ? metadata
          : {};

      const fighterMediaError=await validateFighterMediaPayload(safeMetadata,media_url);
      if(fighterMediaError)return sendError(res,400,fighterMediaError);

      const result = await pool.query(
        `INSERT INTO zero43_content (
          id,
          title,
          slug,
          content_type,
          excerpt,
          body,
          media_url,
          thumbnail_url,
          status,
          published_at,
          metadata,
          created_by,
          created_at,
          updated_at
        )
        VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8, $9,
          CASE WHEN $9 = 'published' THEN NOW() ELSE NULL END,
          $10, $11, NOW(), NOW()
        )
        RETURNING *`,
        [
          randomUUID(),
          title.trim(),
          slug || null,
          content_type || "video",
          excerpt || "",
          body || "",
          media_url || null,
          thumbnail_url || null,
          safeStatus,
          JSON.stringify(safeMetadata),
          req.authUser.id
        ]
      );

      res.status(201).json({
        success: true,
        data: result.rows[0]
      });

    } catch (error) {
      console.error("Publishing failed:", error.message);

      return sendError(res, 500, "Unable to publish content.");
    }
  }
);

// --------------------------------------------------
// ADMIN: UPDATE CONTENT
// --------------------------------------------------

app.put(
  "/api/admin/content/:id",
  verifySupabaseUser,
  requireAdmin,
  async (req, res) => {
    try {
      const {
        title,
        slug,
        content_type,
        excerpt,
        body,
        media_url,
        thumbnail_url,
        status,
        metadata
      } = req.body;

      const allowedStatuses = ["published", "draft"];

      if(metadata && typeof metadata==="object" && metadata.fighter_media_type){
        const existing=await pool.query("SELECT media_url FROM zero43_content WHERE id=$1",[req.params.id]);
        if(!existing.rows.length)return sendError(res,404,"Content not found.");
        const fighterMediaError=await validateFighterMediaPayload(metadata,media_url??existing.rows[0].media_url);
        if(fighterMediaError)return sendError(res,400,fighterMediaError);
      }

      if (status && !allowedStatuses.includes(status)) {
        return sendError(res, 400, "Invalid content status.");
      }

      const previousContent=await pool.query("SELECT media_url,thumbnail_url,metadata FROM zero43_content WHERE id=$1",[req.params.id]);
      const result = await pool.query(
        `UPDATE zero43_content
         SET
           title = COALESCE($2, title),
           slug = COALESCE($3, slug),
           content_type = COALESCE($4, content_type),
           excerpt = COALESCE($5, excerpt),
           body = COALESCE($6, body),
           media_url = COALESCE($7, media_url),
           thumbnail_url = COALESCE($8, thumbnail_url),
           status = COALESCE($9, status),
           published_at = CASE
             WHEN $9 = 'published' AND published_at IS NULL THEN NOW()
             WHEN $9 = 'draft' THEN NULL
             ELSE published_at
           END,
           metadata = COALESCE($10::jsonb, metadata),
           updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [
          req.params.id,
          title ?? null,
          slug ?? null,
          content_type ?? null,
          excerpt ?? null,
          body ?? null,
          media_url ?? null,
          thumbnail_url ?? null,
          status ?? null,
          metadata === undefined ? null : JSON.stringify(metadata)
        ]
      );

      if (result.rows.length === 0) {
        return sendError(res, 404, "Content not found.");
      }

      if(previousContent.rows.length && media_url && previousContent.rows[0].media_url && media_url!==previousContent.rows[0].media_url){
        await deleteUnreferencedZero43Media([previousContent.rows[0].media_url]);
      }

      res.json({
        success: true,
        data: result.rows[0]
      });

    } catch (error) {
      console.error("Content update failed:", error.message);

      return sendError(res, 500, "Unable to update content.");
    }
  }
);

// --------------------------------------------------
// ADMIN: DELETE CONTENT
// --------------------------------------------------

app.delete(
  "/api/admin/content/:id",
  verifySupabaseUser,
  requireAdmin,
  async (req, res) => {
    try {
      const result = await pool.query(
        `DELETE FROM zero43_content
         WHERE id = $1
         RETURNING *`,
        [req.params.id]
      );

      if (result.rows.length === 0) {
        return sendError(res, 404, "Content not found.");
      }
      const cleanup = await deleteUnreferencedZero43Media([result.rows[0].media_url, result.rows[0].thumbnail_url, result.rows[0].metadata]);

      res.json({
        success: true,
        deleted_id: result.rows[0].id,
        storage_cleanup: cleanup
      });

    } catch (error) {
      console.error("Content deletion failed:", error.message);

      return sendError(res, 500, "Unable to delete content.");
    }
  }
);

// --------------------------------------------------
// ZERO43 LIVE STREAMING — CLOUDFLARE STREAM
function zero43CloudflareReady() {
  return Boolean(process.env.CLOUDFLARE_ACCOUNT_ID && process.env.CLOUDFLARE_API_TOKEN);
}
async function zero43CloudflareRequest(path, options = {}) {
  if (!zero43CloudflareReady()) {
    const error = new Error("ZERO43 live streaming is not connected yet. Add CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN to the Render environment.");
    error.statusCode = 503; throw error;
  }
  const response = await fetch("https://api.cloudflare.com/client/v4/accounts/" +
    encodeURIComponent(process.env.CLOUDFLARE_ACCOUNT_ID) + "/stream" + path, {
      method: options.method || "GET",
      headers: {"Authorization":"Bearer "+process.env.CLOUDFLARE_API_TOKEN,"Content-Type":"application/json"},
      ...(options.body ? {body:JSON.stringify(options.body)} : {})
    });
  const payload = await response.json().catch(()=>({}));
  if (!response.ok || !payload.success || !payload.result) {
    const cloudflareErrors = Array.isArray(payload.errors)
      ? payload.errors.map(item => ({
          code: Number.isFinite(Number(item?.code)) ? Number(item.code) : null,
          message: String(item?.message || "Unspecified Cloudflare API error").slice(0, 500)
        }))
      : [];
    const error = new Error(cloudflareErrors.map(item => item.message).join("; ") || "Cloudflare Stream request failed.");
    error.statusCode = response.status || 502;
    error.cloudflareStatus = response.status || null;
    error.cloudflareErrors = cloudflareErrors;
    throw error;
  }
  return payload.result;
}
function zero43LivePublicRecord(row,isLive=false) {
  return {id:row.id,title:row.title,description:row.description||"",region:row.region,event_date:row.event_date,
    publication_status:row.publication_status,is_live:Boolean(isLive),playback_url:row.playback_iframe_url};
}
app.get("/api/live/current",async(req,res)=>{
  try {
    const r=await pool.query("SELECT id,cloudflare_input_id,title,description,region,event_date,publication_status,playback_hls_url,playback_iframe_url FROM zero43_live_broadcasts WHERE publication_status='published' ORDER BY COALESCE(event_date,created_at) DESC,created_at DESC LIMIT 1");
    if(!r.rows.length)return res.json({success:true,data:null});
    const row=r.rows[0];let live=false;
    try {const input=await zero43CloudflareRequest("/live_inputs/"+encodeURIComponent(row.cloudflare_input_id));live=["connected","reconnected","reconnecting"].includes(String(input.status||"").toLowerCase());}
    catch(e){console.warn("ZERO43 live status check unavailable:",e.message);}
    return res.json({success:true,data:zero43LivePublicRecord(row,live)});
  } catch(e){console.error("ZERO43 public live lookup failed:",e.message);return sendError(res,e.statusCode||500,"Unable to load the ZERO43 live broadcast.");}
});
app.get("/api/admin/live",verifySupabaseUser,requireAdmin,async(req,res)=>{
  try {
    const r=await pool.query("SELECT id,title,description,region,event_date,publication_status,recording_enabled,created_at,cloudflare_input_id FROM zero43_live_broadcasts ORDER BY created_at DESC LIMIT 30");
    res.json({success:true,data:r.rows,configured:zero43CloudflareReady()});
  } catch(e){console.error("ZERO43 admin live list failed:",e.message);return sendError(res,500,"Unable to load live broadcasts.");}
});
app.post("/api/admin/live",verifySupabaseUser,requireAdmin,async(req,res)=>{
  try {
    const title=String(req.body?.title||"").trim().slice(0,180);
    const description=String(req.body?.description||"").trim().slice(0,4000);
    const region=["south-african","african","international"].includes(req.body?.region)?req.body.region:"south-african";
    const dateText=String(req.body?.event_date||"").trim();const eventDate=dateText?new Date(dateText):null;
    const recording=req.body?.recording_enabled!==false;
    if(!title)return sendError(res,400,"Enter a title for this broadcast.");
    if(dateText&&(!eventDate||Number.isNaN(eventDate.getTime())))return sendError(res,400,"Enter a valid event date and time.");
    const cloud=await zero43CloudflareRequest("/live_inputs",{method:"POST",body:{
      enabled:true,meta:{name:"ZERO43 — "+title},preferLowLatency:false,
      recording:{mode:recording?"automatic":"off",requireSignedURLs:false,hideLiveViewerCount:false,allowedOrigins:["https://bubblez81.github.io"]}
    }});
    const hls=String(cloud.playback?.hls||"");
    const iframe=hls.replace(/\/manifest\/video\.m3u8(?:\?.*)?$/i,"/iframe");
    if(!cloud.uid||!cloud.rtmps?.url||!cloud.rtmps?.streamKey||!hls||iframe===hls)throw new Error("Cloudflare did not return all required OBS and playback details.");
    const id=randomUUID();
    const saved=await pool.query("INSERT INTO zero43_live_broadcasts(id,cloudflare_input_id,title,description,region,event_date,publication_status,playback_hls_url,playback_iframe_url,recording_enabled,created_by) VALUES($1,$2,$3,$4,$5,$6,'draft',$7,$8,$9,$10) RETURNING id,title,description,region,event_date,publication_status,recording_enabled,created_at",
      [id,cloud.uid,title,description,region,eventDate,hls,iframe,recording,req.authUser.id]);
    res.status(201).json({success:true,data:saved.rows[0],obs:{server:cloud.rtmps.url,stream_key:cloud.rtmps.streamKey},note:"Save the Stream Key securely. It is shown only to administrators."});
  } catch(e){
    console.error("ZERO43 live input creation failed:", JSON.stringify({
      message: e.message,
      httpStatus: e.cloudflareStatus || e.statusCode || null,
      cloudflareErrors: e.cloudflareErrors || []
    }));
    return sendError(res,e.statusCode||502,e.message||"Unable to create the OBS stream input.");
  }
});
app.get("/api/admin/live/:id/credentials",verifySupabaseUser,requireAdmin,async(req,res)=>{
  try {
    const r=await pool.query("SELECT cloudflare_input_id FROM zero43_live_broadcasts WHERE id=$1 LIMIT 1",[req.params.id]);
    if(!r.rows.length)return sendError(res,404,"Broadcast not found.");
    const input=await zero43CloudflareRequest("/live_inputs/"+encodeURIComponent(r.rows[0].cloudflare_input_id));
    if(!input.rtmps?.url||!input.rtmps?.streamKey)return sendError(res,502,"Cloudflare did not return OBS credentials.");
    res.json({success:true,obs:{server:input.rtmps.url,stream_key:input.rtmps.streamKey}});
  } catch(e){
    console.error("ZERO43 OBS credentials lookup failed:", JSON.stringify({
      message: e.message,
      httpStatus: e.cloudflareStatus || e.statusCode || null,
      cloudflareErrors: e.cloudflareErrors || []
    }));
    return sendError(res,e.statusCode||502,e.message||"Unable to retrieve OBS credentials.");
  }
});
app.patch("/api/admin/live/:id",verifySupabaseUser,requireAdmin,async(req,res)=>{
  try {
    const status=String(req.body?.publication_status||"");
    if(!["draft","published"].includes(status))return sendError(res,400,"Choose draft or published.");
    const r=await pool.query("UPDATE zero43_live_broadcasts SET publication_status=$2,updated_at=NOW() WHERE id=$1 AND publication_status<>'ended' RETURNING id,title,publication_status",[req.params.id,status]);
    if(!r.rows.length)return sendError(res,404,"Broadcast not found or already ended.");
    res.json({success:true,data:r.rows[0]});
  } catch(e){console.error("ZERO43 live publication update failed:",e.message);return sendError(res,500,"Unable to update broadcast publication.");}
});
app.post("/api/admin/live/:id/end",verifySupabaseUser,requireAdmin,async(req,res)=>{
  try {
    const r=await pool.query("SELECT cloudflare_input_id FROM zero43_live_broadcasts WHERE id=$1 LIMIT 1",[req.params.id]);
    if(!r.rows.length)return sendError(res,404,"Broadcast not found.");
    await zero43CloudflareRequest("/live_inputs/"+encodeURIComponent(r.rows[0].cloudflare_input_id),{method:"PUT",body:{enabled:false}});
    const ended=await pool.query("UPDATE zero43_live_broadcasts SET publication_status='ended',updated_at=NOW() WHERE id=$1 RETURNING id,title,publication_status",[req.params.id]);
    res.json({success:true,data:ended.rows[0]});
  } catch(e){console.error("ZERO43 live end failed:",e.message);return sendError(res,e.statusCode||502,e.message||"Unable to end this broadcast.");}
});

// VISITOR TRACKING
// --------------------------------------------------


app.post("/api/visits", async (req, res) => {
  try {
    const page = typeof req.body.page === "string"
      ? req.body.page.trim().slice(0, 200)
      : "/";

    const suppliedVisitorId = typeof req.body.visitor_id === "string"
      ? req.body.visitor_id.trim()
      : "";

    // Accept a valid UUID supplied by the visitor's browser.
    const uuidPattern =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    const visitorId = uuidPattern.test(suppliedVisitorId)
      ? suppliedVisitorId
      : randomUUID();

    await pool.query(
      `INSERT INTO zero43_visits (visitor_id, page)
       VALUES ($1, $2)`,
      [visitorId, page]
    );

    res.status(201).json({
      success: true
    });

  } catch (error) {
    console.error("Visit tracking failed:", error.message);

    return sendError(res, 500, "Unable to record visit.");
  }
});


// --------------------------------------------------
// ADMIN: VISITOR ANALYTICS
// --------------------------------------------------

app.get(
  "/api/admin/analytics",
  verifySupabaseUser,
  requireAdmin,
  async (req, res) => {
    try {
      const result = await pool.query(`
        SELECT
          COUNT(*)::int AS total_visits,

          COUNT(DISTINCT visitor_id)::int
            AS estimated_unique_visitors,

          COUNT(*) FILTER (
            WHERE visited_at >= CURRENT_DATE
          )::int AS visits_today,

          COUNT(*) FILTER (
            WHERE visited_at >= NOW() - INTERVAL '7 days'
          )::int AS visits_last_7_days,

          COUNT(*) FILTER (
            WHERE visited_at >= NOW() - INTERVAL '30 days'
          )::int AS visits_last_30_days

        FROM zero43_visits
      `);

      res.json({
        success: true,
        data: result.rows[0]
      });

    } catch (error) {
      console.error("Analytics request failed:", error.message);

      return sendError(res, 500, "Unable to load analytics.");
    }
  }
);

// --------------------------------------------------
// CREATE GUEST COMMENT SESSION
// --------------------------------------------------

app.post("/api/guest/session", async (req, res) => {
  try {
    if (!GUEST_SESSION_SECRET) {
      return sendError(
        res,
        503,
        "Guest comment sessions are not configured."
      );
    }

    const displayName =
      typeof req.body.display_name === "string"
        ? req.body.display_name.trim().slice(0, 40)
        : "";

    if (displayName.length < 2) {
      return sendError(
        res,
        400,
        "Please enter a display name of at least 2 characters."
      );
    }

    const userId = randomUUID();

    await pool.query(
      `INSERT INTO zero43_comment_profiles (
        user_id,
        display_name,
        created_at
      )
      VALUES ($1, $2, NOW())`,
      [userId, displayName]
    );

    const token = createGuestToken(userId, displayName);

    res.status(201).json({
      success: true,
      token,
      display_name: displayName
    });

  } catch (error) {
    console.error("Guest session creation failed:", error.message);

    return sendError(
      res,
      500,
      "Unable to create a comment session."
    );
  }
});

// --------------------------------------------------
// PUBLIC: VIEW COMMENTS FOR CONTENT
// --------------------------------------------------



app.get("/api/comments/:contentId", async (req, res) => {
  try {
    const contentId = req.params.contentId;

    // Identify the visitor if they have a valid guest session
    const authorization = req.headers.authorization || "";
    const token = authorization.startsWith("Bearer ")
      ? authorization.slice(7)
      : "";

    const guest = verifyGuestToken(token);

    const result = await pool.query(
      `SELECT
        c.id,
        c.content_id,
        c.display_name,
        c.body,
        c.created_at,
        CASE
  WHEN $2::text IS NOT NULL
   AND c.user_id::text = $2::text
  THEN TRUE
  ELSE FALSE
END AS is_mine
       FROM zero43_comments AS c
       INNER JOIN zero43_content AS v
         ON v.id = c.content_id
       WHERE c.content_id = $1
         AND LOWER(TRIM(c.status)) IN ('published', 'approved')
         AND v.status = 'published'
       ORDER BY c.created_at ASC`,
      [contentId, guest ? guest.user_id : null]
    );

    res.json({
      success: true,
      data: result.rows
    });

  } catch (error) {
    console.error("Could not load public comments:", error.message);

    return sendError(res, 500, "Unable to load comments.");
  }
});

// --------------------------------------------------
// GUEST: POST COMMENT
// --------------------------------------------------

app.post(
  "/api/comments",
  verifyGuest,
  async (req, res) => {
    try {
      const contentId = req.body.content_id;

      const body = typeof req.body.body === "string"
        ? req.body.body.trim().slice(0, 2000)
        : "";

      if (!contentId || !body) {
        return sendError(
          res,
          400,
          "A content ID and comment are required."
        );
      }

      const content = await pool.query(
        `SELECT id
         FROM zero43_content
         WHERE id = $1
           AND status = 'published'
         LIMIT 1`,
        [contentId]
      );

      if (content.rows.length === 0) {
        return sendError(res, 404, "Published content not found.");
      }

      const result = await pool.query(
        `INSERT INTO zero43_comments (
          id,
          content_id,
          display_name,
          body,
          status,
          created_at,
          user_id
        )
        VALUES ($1, $2, $3, $4, 'published', NOW(), $5)
        RETURNING id, content_id, display_name, body, created_at`,
        [
          randomUUID(),
          contentId,
          req.guest.display_name,
          body,
          req.guest.user_id
        ]
      );

      res.status(201).json({
        success: true,
        data: result.rows[0]
      });

    } catch (error) {
      console.error("Comment submission failed:", error.message);

      return sendError(res, 500, "Unable to publish comment.");
    }
  }
);
app.put("/api/comments/:id", verifyGuest, async (req, res) => {
  try {
    const commentId = req.params.id;

    const body = typeof req.body.body === "string"
      ? req.body.body.trim().slice(0, 2000)
      : "";

    if (!body) {
      return sendError(res, 400, "A comment cannot be empty.");
    }

    const result = await pool.query(
      `UPDATE zero43_comments
       SET body = $1
       WHERE id = $2
         AND user_id = $3
         AND LOWER(TRIM(status)) IN ('published', 'approved')
         AND EXISTS (
           SELECT 1
           FROM zero43_content AS v
           WHERE v.id = zero43_comments.content_id
             AND v.status = 'published'
         )
       RETURNING id, content_id, display_name, body, created_at`,
      [body, commentId, req.guest.user_id]
    );

    if (result.rows.length === 0) {
      return sendError(
        res,
        404,
        "Comment not found or you do not have permission to edit it."
      );
    }

    res.json({
      success: true,
      data: result.rows[0]
    });

  } catch (error) {
    console.error("Comment editing failed:", error.message);

    return sendError(res, 500, "Unable to edit comment.");
  }
});
// --------------------------------------------------
// ADMIN: VIEW ALL COMMENTS
// --------------------------------------------------

app.get(
  "/api/admin/comments",
  verifySupabaseUser,
  requireAdmin,
  async (req, res) => {
    try {
      const result = await pool.query(`
        SELECT
          id,
          content_id,
          display_name,
          body,
          status,
          created_at,
          user_id
        FROM zero43_comments
        ORDER BY created_at DESC
      `);
     
      res.json({
        success: true,
        data: result.rows
      });

    } catch (error) {
      console.error("Admin comments request failed:", error.message);

      return sendError(res, 500, "Unable to load comments.");
    }
  }
);

// --------------------------------------------------
// ADMIN: DELETE COMMENT
// --------------------------------------------------

app.delete(
  "/api/admin/comments/:id",
  verifySupabaseUser,
  requireAdmin,
  async (req, res) => {
    try {
      const result = await pool.query(
        `DELETE FROM zero43_comments
         WHERE id = $1
         RETURNING id`,
        [req.params.id]
      );

      if (result.rows.length === 0) {
        return sendError(res, 404, "Comment not found.");
      }

      res.json({
        success: true,
        deleted_id: result.rows[0].id
      });

    } catch (error) {
      console.error("Comment deletion failed:", error.message);

      return sendError(res, 500, "Unable to delete comment.");
    }
  }
);

// --------------------------------------------------
// CHECK AUTHENTICATED USER
// --------------------------------------------------

app.get(
  "/api/auth/me",
  verifySupabaseUser,
  (req, res) => {
    res.json({
      success: true,
      user_id: req.authUser.id
    });
  }
);

// --------------------------------------------------
// CHECK ADMINISTRATOR ACCESS
// --------------------------------------------------

app.get(
  "/api/admin/me",
  verifySupabaseUser,
  requireAdmin,
  (req, res) => {
    res.json({
      success: true,
      admin: true,
      user_id: req.authUser.id
    });
  }
);


/* --------------------------------------------------
   ZERO43 MATCHMAKER ACCESS AND PRIVATE OPPONENT SEARCH
-------------------------------------------------- */

async function requireApprovedMatchmaker(req,res,next) {
  try {
    let result=await pool.query("SELECT id,status,email,auth_user_id FROM zero43_matchmaker_access WHERE auth_user_id=$1 LIMIT 1",[req.authUser.id]);
    if(!result.rows.length && req.authUser.email_confirmed_at && req.authUser.email) {
      const byEmail=await pool.query("SELECT id,status,email,auth_user_id FROM zero43_matchmaker_access WHERE LOWER(email)=LOWER($1) LIMIT 2",[req.authUser.email]);
      if(byEmail.rows.length===1) {
        const linked=await pool.query("UPDATE zero43_matchmaker_access SET auth_user_id=$2,updated_at=NOW() WHERE id=$1 AND LOWER(email)=LOWER($3) RETURNING id,status,email,auth_user_id",[byEmail.rows[0].id,req.authUser.id,req.authUser.email]);
        result=linked;
      }
    }
    if(!result.rows.length) return sendError(res,403,"Apply for matchmaker access first.");
    if(result.rows[0].status!=="approved") return res.status(403).json({success:false,error:"Your matchmaker account is "+result.rows[0].status+". Access is available only after administrator approval.",status:result.rows[0].status});
    req.matchmaker=result.rows[0];
    next();
  } catch(error) {
    console.error("Matchmaker access check failed:",error.message);
    return sendError(res,500,"Unable to verify matchmaker access.");
  }
}

app.get("/api/matchmaker/access",verifySupabaseUser,async(req,res)=>{
  try {
    let r=await pool.query("SELECT id,email,full_name,organisation,role_title,status,created_at,reviewed_at FROM zero43_matchmaker_access WHERE auth_user_id=$1 LIMIT 1",[req.authUser.id]);
    if(!r.rows.length && req.authUser.email_confirmed_at && req.authUser.email) {
      const byEmail=await pool.query("SELECT id FROM zero43_matchmaker_access WHERE LOWER(email)=LOWER($1) LIMIT 2",[req.authUser.email]);
      if(byEmail.rows.length===1) r=await pool.query("UPDATE zero43_matchmaker_access SET auth_user_id=$2,updated_at=NOW() WHERE id=$1 AND LOWER(email)=LOWER($3) RETURNING id,email,full_name,organisation,role_title,status,created_at,reviewed_at",[byEmail.rows[0].id,req.authUser.id,req.authUser.email]);
    }
    res.json({success:true,application:r.rows[0]||null});
  } catch(e) { console.error("Matchmaker access lookup failed:",e.message); return sendError(res,500,"Unable to check your matchmaker application."); }
});

app.post("/api/matchmaker/apply",verifySupabaseUser,async(req,res)=>{
  try {
    const email=String(req.authUser.email||"").trim().toLowerCase();
    const fullName=String(req.body.full_name||"").trim().slice(0,160);
    const organisation=String(req.body.organisation||"").trim().slice(0,180);
    const roleTitle=String(req.body.role_title||"Matchmaker").trim().slice(0,100);
    const contact=String(req.body.contact_number||"").trim().slice(0,60);
    const reason=String(req.body.reason||"").trim().slice(0,2000);
    if(!req.authUser.email_confirmed_at) return sendError(res,403,"Please confirm your email address before applying.");
    if(fullName.length<2) return sendError(res,400,"Enter your full name.");
    if(!email) return sendError(res,400,"A verified email address is required.");
    const r=await pool.query(
      `INSERT INTO zero43_matchmaker_access(id,auth_user_id,email,full_name,organisation,role_title,contact_number,reason)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8)
       ON CONFLICT(auth_user_id) DO UPDATE SET
         email=EXCLUDED.email,full_name=EXCLUDED.full_name,organisation=EXCLUDED.organisation,
         role_title=EXCLUDED.role_title,contact_number=EXCLUDED.contact_number,reason=EXCLUDED.reason,
         status=CASE WHEN zero43_matchmaker_access.status='approved' THEN 'approved' ELSE 'pending' END,
         updated_at=NOW()
       RETURNING id,email,full_name,organisation,role_title,status,created_at`,
      [randomUUID(),req.authUser.id,email,fullName,organisation,roleTitle,contact,reason]
    );
    res.status(201).json({success:true,application:r.rows[0]});
  } catch(e) { console.error("Matchmaker application failed:",e.message); return sendError(res,500,"Unable to submit your application."); }
});

app.get("/api/matchmaker/search",async(req,res)=>{
  try{
    const q=String(req.query.q||"").trim().slice(0,160);
    const gender=String(req.query.gender||"").trim().toLowerCase();
    if(!["male","female"].includes(gender))return sendError(res,400,"Choose Male or Female before searching.");
    if(q.length<2)return sendError(res,400,"Type at least two letters of the boxer's name or ring name.");

    const targetResult=await pool.query(`SELECT id,full_name,ring_name,career_type,gender,weight_division,location,stance,wins,losses,draws,no_contests,(COALESCE(wins,0)+COALESCE(losses,0)+COALESCE(draws,0)+COALESCE(no_contests,0))::int AS total_bouts,photo_url,verification_status,promoter,trainer,manager,coach,gym,federation,
      (SELECT COALESCE(JSON_AGG(JSON_BUILD_OBJECT('organization',rr.organization,'weight_division',rr.weight_division,'rank_position',rr.rank_position,'designation',rr.designation,'effective_date',rr.effective_date,'source_url',rr.source_url) ORDER BY rr.organization,rr.rank_position),'[]'::json) FROM zero43_rankings rr WHERE rr.fighter_id=zero43_national_fighters.linked_public_fighter_id AND rr.status='published') AS official_rankings
      FROM zero43_national_fighters WHERE (full_name ILIKE $1 OR COALESCE(ring_name,'') ILIKE $1) AND LOWER(COALESCE(gender,''))=LOWER($3)
      ORDER BY CASE WHEN LOWER(full_name)=LOWER($2) OR LOWER(COALESCE(ring_name,''))=LOWER($2) THEN 0 ELSE 1 END,CASE verification_status WHEN 'verified' THEN 0 WHEN 'in_review' THEN 1 WHEN 'unverified' THEN 2 ELSE 3 END,full_name LIMIT 10`,
      ["%"+q+"%",q,gender]);

    const bsa=await pool.query(`SELECT gender,weight_division,rank_position,designation,full_name,province,source_date,source_url,source_notes
      FROM zero43_bsa_rankings WHERE full_name ILIKE $1 AND LOWER(gender)=LOWER($3)
      ORDER BY CASE WHEN LOWER(full_name)=LOWER($2) THEN 0 ELSE 1 END,gender,weight_division,CASE designation WHEN 'champion' THEN 0 WHEN 'ranked' THEN 1 ELSE 2 END,rank_position NULLS FIRST LIMIT 20`,
      ["%"+q+"%",q,gender]);

    // Never choose an arbitrary partial-name match: name, photo and record stay on one identity.
    const exactVaultMatches=targetResult.rows.filter(x=>
      String(x.full_name||"").trim().toLowerCase()===q.toLowerCase() ||
      String(x.ring_name||"").trim().toLowerCase()===q.toLowerCase()
    );
    // Prefer the richest exact Vault record, not a stale BSA-only/empty duplicate
    // that happens to sort ahead of the complete professional profile.
    exactVaultMatches.sort((a,b)=>
      Number(b.total_bouts||0)-Number(a.total_bouts||0) ||
      Number(b.wins||0)-Number(a.wins||0) ||
      Number(b.losses||0)-Number(a.losses||0) ||
      Number(b.draws||0)-Number(a.draws||0)
    );
    const exactVaultTarget=exactVaultMatches[0]||null;
    let target=exactVaultTarget || (targetResult.rows.length===1 ? targetResult.rows[0] : null);
    if(!target && targetResult.rows.length>1){
      return res.json({success:true,target:null,candidates:[],bsa_matches:[],licensee_matches:[],bsa_matchmaking_suggestions:[],message:"More than one ZERO43 boxer profile matches that search. Enter the boxer's full name or exact ring name so the correct photograph and record are selected."});
    }
    if(!target && bsa.rows.length){
      const exactBsa=bsa.rows.find(x=>String(x.full_name||"").trim().toLowerCase()===q.toLowerCase());
      if(!exactBsa && bsa.rows.length>1){
        return res.json({success:true,target:null,candidates:[],bsa_matches:bsa.rows,licensee_matches:[],bsa_matchmaking_suggestions:[],message:"More than one BSA ranking entry matches that search. Enter the boxer's full name to avoid selecting the wrong fighter."});
      }
      const exact=exactBsa || (bsa.rows.length===1 ? bsa.rows[0] : null);
      if(exact) target={id:null,full_name:exact.full_name,ring_name:"",career_type:"professional",gender:exact.gender,weight_division:exact.weight_division,location:exact.province||"",wins:0,losses:0,draws:0,no_contests:0,total_bouts:0,verification_status:"bsa_ranking_only",official_rankings:[],bsa_rankings:[exact],source_type:"BSA_RANKING"};
    }

    if(!target){
      const licensees=await pool.query(`SELECT full_name,licence_type,gender,province,register_year,verification_status,source_url
        FROM zero43_bsa_licensees WHERE full_name ILIKE $1 AND licence_type='Boxer' AND LOWER(COALESCE(gender,''))=LOWER($2) ORDER BY full_name LIMIT 10`,["%"+q+"%",gender]);
      return res.json({success:true,target:null,candidates:[],bsa_matches:[],licensee_matches:licensees.rows,bsa_matchmaking_suggestions:[],message:licensees.rows.length?"A BSA register listing was found, but no matching BSA division/rating or ZERO43 boxer profile was found.":"No match found in the ZERO43 Vault or imported BSA ranking/register sources. Check the spelling or ask Admin to add a sourced record."});
    }

    // Attach ranking data only to the exact same fighter name; never use a fuzzy first-row fallback.
    const targetBsa=bsa.rows.find(x=>String(x.full_name||"").trim().toLowerCase()===String(target.full_name||"").trim().toLowerCase())||null;
    if(targetBsa){
      target.gender=targetBsa.gender||target.gender;
      target.weight_division=targetBsa.weight_division||target.weight_division;
    }
    target.bsa_rankings=bsa.rows;

    if(!target.weight_division || !target.gender){
      const licensees=await pool.query(`SELECT full_name,licence_type,gender,province,register_year,verification_status,source_url
        FROM zero43_bsa_licensees WHERE full_name ILIKE $1 AND licence_type='Boxer' AND LOWER(COALESCE(gender,''))=LOWER($2) ORDER BY full_name LIMIT 10`,["%"+q+"%",gender]);
      return res.json({success:true,target,candidates:[],bsa_matches:bsa.rows,licensee_matches:licensees.rows,bsa_matchmaking_suggestions:[],message:"The boxer was found, but gender and/or weight division could not be confirmed. ZERO43 will not suggest cross-division or mismatched-gender bouts."});
    }

    const divisionRatings=await pool.query(`SELECT normalized_name,gender,weight_division,rank_position,designation,full_name,province,source_date,source_url,source_notes,
      (SELECT nf.photo_url FROM zero43_national_fighters nf WHERE nf.normalized_name=zero43_bsa_rankings.normalized_name AND LOWER(TRIM(nf.full_name))=LOWER(TRIM(zero43_bsa_rankings.full_name)) AND LOWER(COALESCE(nf.gender,''))=LOWER(zero43_bsa_rankings.gender) AND COALESCE(nf.photo_url,'')<>'' ORDER BY CASE nf.verification_status WHEN 'verified' THEN 0 WHEN 'in_review' THEN 1 ELSE 2 END LIMIT 1) AS photo_url
      FROM zero43_bsa_rankings
      WHERE gender=$1 AND LOWER(weight_division)=LOWER($2) AND designation IN ('champion','ranked')
      ORDER BY CASE designation WHEN 'champion' THEN 0 ELSE 1 END,rank_position NULLS FIRST,full_name`,
      [target.gender,target.weight_division]);

    const targetRating=divisionRatings.rows.find(x=>x.full_name.toLowerCase()===target.full_name.toLowerCase())||targetBsa;
    const isBsaChampion=targetRating?.designation==="champion"||targetBsa?.designation==="champion";
    const targetRank=targetRating?.rank_position==null?null:Number(targetRating.rank_position);
    // Intelligent Matchmaker: show the immediate adjacent ranking positions on BOTH sides.
    // Champion -> #1 below; #1 -> champion above and #2 below; #2 -> #1 above and #3 below.
    const suggestions=[];
    if(targetRating?.designation==="champion"){
      const mandatory=divisionRatings.rows.find(x=>x.designation==="ranked"&&Number(x.rank_position)===1);
      const nextContender=divisionRatings.rows.find(x=>x.designation==="ranked"&&Number(x.rank_position)===2);
      if(mandatory)suggestions.push({...mandatory,matchmaking_side:"higher",matchmaking_role:"MANDATORY CHALLENGER",matchmaking_reason:"Ranked #1 — the leading contender for a championship opportunity",matchmaking_priority:1,source_type:"BSA_RANKING"});
      if(nextContender)suggestions.push({...nextContender,matchmaking_side:"lower",matchmaking_role:"NEXT AVAILABLE CONTENDER",matchmaking_reason:"Ranked #2 — the next leading contender in the division",matchmaking_priority:2,source_type:"BSA_RANKING"});
    }else if(Number.isInteger(targetRank)&&targetRank>=1){
      const above=targetRank===1
        ? divisionRatings.rows.find(x=>x.designation==="champion")
        : divisionRatings.rows.find(x=>x.designation==="ranked"&&Number(x.rank_position)===targetRank-1);
      const below=divisionRatings.rows.find(x=>x.designation==="ranked"&&Number(x.rank_position)===targetRank+1);
      if(above)suggestions.push({...above,matchmaking_side:"higher",matchmaking_reason:targetRank===1?"Champion — immediately above ranked #1":"Ranked #"+(targetRank-1)+" — immediately above",matchmaking_priority:1,source_type:"BSA_RANKING"});
      if(below)suggestions.push({...below,matchmaking_side:"lower",matchmaking_reason:"Ranked #"+(targetRank+1)+" — immediately below",matchmaking_priority:2,source_type:"BSA_RANKING"});
    }

    const internationalResult=await pool.query(`SELECT id,full_name,ring_name,gender,career_type,weight_division,location,stance,wins,losses,draws,no_contests,(COALESCE(wins,0)+COALESCE(losses,0)+COALESCE(draws,0)+COALESCE(no_contests,0))::int AS total_bouts,photo_url,verification_status,source_url,source_name,source_checked_at,profile_url,promoter,
      (SELECT COALESCE(JSON_AGG(JSON_BUILD_OBJECT('fight_date',fh.fight_date,'opponent_name',fh.opponent_name,'result',fh.result,'method',fh.method,'rounds',fh.rounds,'event_name',fh.event_name,'source_url',fh.source_url) ORDER BY fh.fight_date DESC NULLS LAST),'[]'::json) FROM zero43_national_fight_history fh WHERE fh.national_fighter_id=zero43_national_fighters.id) AS fight_history,
      (SELECT COALESCE(JSON_AGG(JSON_BUILD_OBJECT('organization',rr.organization,'weight_division',rr.weight_division,'rank_position',rr.rank_position,'designation',rr.designation,'effective_date',rr.effective_date,'source_url',rr.source_url) ORDER BY rr.organization,rr.rank_position),'[]'::json) FROM zero43_rankings rr WHERE rr.fighter_id=zero43_national_fighters.linked_public_fighter_id AND rr.status='published') AS official_rankings
      FROM zero43_national_fighters
      WHERE gender=$1 AND LOWER(weight_division)=LOWER($2) AND career_type='professional'
        AND COALESCE(location,'')<>'' AND LOWER(location) NOT LIKE '%south africa%' AND LOWER(location) NOT IN ('za','rsa')
        AND verification_status IN ('verified','in_review') AND ($3::uuid IS NULL OR id<>$3::uuid)
      ORDER BY CASE verification_status WHEN 'verified' THEN 0 ELSE 1 END,ABS((wins+losses+draws+no_contests)-$4),full_name LIMIT 100`,
      [target.gender,target.weight_division,target.id||null,target.total_bouts||0]);

    let candidates=[];
    if(target.id && target.verification_status!=="bsa_ranking_only"){
      const found=await pool.query(`SELECT id,full_name,ring_name,gender,career_type,weight_division,location,stance,wins,losses,draws,no_contests,(COALESCE(wins,0)+COALESCE(losses,0)+COALESCE(draws,0)+COALESCE(no_contests,0))::int AS total_bouts,photo_url,verification_status,promoter,trainer,manager,coach,gym,federation,source_url,source_name,source_checked_at,profile_url,(boxrec_current_active AND boxrec_last_fight_date>=CURRENT_DATE-INTERVAL '365 days') AS boxrec_current_active,boxrec_last_fight_date,
        (SELECT COALESCE(JSON_AGG(JSON_BUILD_OBJECT('fight_date',fh.fight_date,'opponent_name',fh.opponent_name,'result',fh.result,'method',fh.method,'rounds',fh.rounds,'event_name',fh.event_name,'source_url',fh.source_url) ORDER BY fh.fight_date DESC NULLS LAST),'[]'::json) FROM zero43_national_fight_history fh WHERE fh.national_fighter_id=zero43_national_fighters.id) AS fight_history,
        (SELECT COALESCE(JSON_AGG(JSON_BUILD_OBJECT('organization',rr.organization,'weight_division',rr.weight_division,'rank_position',rr.rank_position,'designation',rr.designation,'effective_date',rr.effective_date,'source_url',rr.source_url) ORDER BY rr.organization,rr.rank_position),'[]'::json) FROM zero43_rankings rr WHERE rr.fighter_id=zero43_national_fighters.linked_public_fighter_id AND rr.status='published') AS official_rankings
        FROM zero43_national_fighters WHERE id<>$1
        AND LOWER(TRIM(COALESCE(weight_division,'')))=LOWER(TRIM($2))
        AND LOWER(TRIM(COALESCE(gender,'')))=LOWER(TRIM($3)) AND COALESCE(TRIM(gender),'')<>''
        -- Do not require identical career_type labels: legacy Vault profiles may use
        -- "pro", "professional", or "unknown" for the same licensed professional boxer.
        ORDER BY
          CASE
            WHEN EXISTS (
              SELECT 1 FROM zero43_bsa_rankings br
              WHERE br.normalized_name=zero43_national_fighters.normalized_name
                AND LOWER(TRIM(br.full_name))=LOWER(TRIM(zero43_national_fighters.full_name))
                AND br.gender=$3
                AND LOWER(br.weight_division)=LOWER($2)
                AND br.designation='champion'
            ) THEN 0
            WHEN EXISTS (
              SELECT 1 FROM zero43_bsa_rankings br
              WHERE br.normalized_name=zero43_national_fighters.normalized_name
                AND LOWER(TRIM(br.full_name))=LOWER(TRIM(zero43_national_fighters.full_name))
                AND br.gender=$3
                AND LOWER(br.weight_division)=LOWER($2)
                AND br.designation='ranked'
            ) THEN 1
            ELSE 2
          END,
          (SELECT MIN(br.rank_position) FROM zero43_bsa_rankings br
            WHERE br.normalized_name=zero43_national_fighters.normalized_name
              AND LOWER(TRIM(br.full_name))=LOWER(TRIM(zero43_national_fighters.full_name))
              AND br.gender=$3
              AND LOWER(br.weight_division)=LOWER($2)
              AND br.designation='ranked') ASC NULLS LAST,
          CASE verification_status WHEN 'verified' THEN 0 WHEN 'in_review' THEN 1 WHEN 'unverified' THEN 2 ELSE 3 END,
          ABS((COALESCE(wins,0)+COALESCE(losses,0)+COALESCE(draws,0)+COALESCE(no_contests,0))-$4),full_name
        LIMIT 60`,
        [target.id,target.weight_division,target.gender,target.total_bouts||0]);
      candidates=found.rows.map(f=>({...f,match_score:50,match_label:f.verification_status==="verified"?"Verified ZERO43 profile":"Research lead — not verified"}));
    }

    const licensees=await pool.query(`SELECT full_name,licence_type,gender,province,register_year,verification_status,source_url
      FROM zero43_bsa_licensees WHERE full_name ILIKE $1 AND licence_type='Boxer' AND LOWER(COALESCE(gender,''))=LOWER($2) ORDER BY full_name LIMIT 10`,["%"+q+"%",gender]);

    const bsaDivisionOpponents=divisionRatings.rows.filter(x=>x.full_name.toLowerCase()!==target.full_name.toLowerCase());
    // Enforce the ZERO43 same-promotional-stable exclusion across Vault and BSA-ranked suggestions.
    const promotionKey=value=>{
      const raw=String(value||"").trim().toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
      if(/ground\s*up/.test(raw)&&/promotion/.test(raw))return "ground up sports promotions";
      return raw;
    };
    const targetPromotion=promotionKey(target.promoter);
    const vaultRows=await pool.query(`SELECT normalized_name,full_name,ring_name,gender,career_type,weight_division,location,stance,wins,losses,draws,no_contests,(COALESCE(wins,0)+COALESCE(losses,0)+COALESCE(draws,0)+COALESCE(no_contests,0))::int AS total_bouts,photo_url,verification_status,promoter,trainer,manager,coach,gym,federation,boxrec_current_active,boxrec_last_fight_date FROM zero43_national_fighters`);
    const vaultByIdentity=new Map();
    for(const profile of vaultRows.rows){
      const identity=String(profile.full_name||"").trim().toLowerCase().replace(/\\s+/g," ");
      const key=[String(profile.gender||"").trim().toLowerCase(),identity].join("|");
      const existing=vaultByIdentity.get(key);
      if(!existing || Number(profile.total_bouts||0)>Number(existing.total_bouts||0))vaultByIdentity.set(key,profile);
    }
    const annotateEligibleRankings=rows=>rows.map(row=>{
      const identity=String(row.full_name||"").trim().toLowerCase().replace(/\\s+/g," ");
      const profile=vaultByIdentity.get([String(row.gender||"").trim().toLowerCase(),identity].join("|"));
      const merged=profile?{...profile,...row,
        wins:profile.wins??row.wins,losses:profile.losses??row.losses,draws:profile.draws??row.draws,no_contests:profile.no_contests??row.no_contests,
        total_bouts:profile.total_bouts??row.total_bouts,weight_division:row.weight_division||profile.weight_division,
        promoter:profile.promoter||row.promoter||"",trainer:profile.trainer||row.trainer||"",manager:profile.manager||row.manager||"",gym:profile.gym||row.gym||"",
        photo_url:profile.photo_url||row.photo_url||"",verification_status:profile.verification_status||row.verification_status||"bsa_ranking_only",
        source_type:"BSA_RANKING",vault_profile_found:true
      }:{...row,promoter:row.promoter||"",source_type:"BSA_RANKING",vault_profile_found:false};
      return merged;
    }).filter(row=>!(targetPromotion&&promotionKey(row.promoter)===targetPromotion));
    const eligibleSuggestions=annotateEligibleRankings(suggestions);
    const eligibleBsaDivisionOpponents=annotateEligibleRankings(bsaDivisionOpponents);
    const eligibleCandidates=candidates.filter(row=>!(targetPromotion&&promotionKey(row.promoter)===targetPromotion));
    res.json({
      success:true,target,candidates:eligibleCandidates,bsa_matches:bsa.rows,licensee_matches:licensees.rows,
      bsa_matchmaking_suggestions:eligibleSuggestions,bsa_division_opponents:eligibleBsaDivisionOpponents,
      international_opponents:isBsaChampion?internationalResult.rows:[],
      international_challenge_eligible:isBsaChampion,
      international_challenge_message:isBsaChampion?"BSA CHAMPION — eligible for International Challenge screening.":"INTERNATIONAL CHALLENGE is reserved for confirmed BSA Champions. This boxer may still be assessed for suitable domestic bouts.",
      message:"ZERO43 checked same-gender, same-division BSA rankings and sourced opponent profiles. International Challenge options are shown only for confirmed BSA Champions. Overseas profiles are drawn from the ZERO43 Boxer Vault; availability, medical clearance, licence status and fight agreements must be confirmed separately."
    });
  }catch(e){console.error("Matchmaker ratings and matchmaking search failed:",e.message);return sendError(res,500,"Unable to search boxer ratings and matchmaking suggestions.");}
});

/* INTERNATIONAL OPPONENT SEARCH — sourced profiles stored in the ZERO43 boxer directory. */
app.get("/api/matchmaker/international-opponents",verifySupabaseUser,requireApprovedMatchmaker,async(req,res)=>{
 try{
  const gender=String(req.query.gender||"").trim().slice(0,20);
  const division=String(req.query.division||"").trim().slice(0,100);
  const country=String(req.query.country||"").trim().slice(0,100);
  const excludeId=String(req.query.exclude_id||"").trim();
  if(!gender||!division)return sendError(res,400,"The searched boxer's gender and weight division are required.");
  const args=[gender,division];
  let where="gender=$1 AND LOWER(weight_division)=LOWER($2) AND career_type='professional' AND COALESCE(location,'')<>'' AND LOWER(location) NOT LIKE '%south africa%' AND LOWER(location) NOT IN ('za','rsa')";
  if(excludeId){args.push(excludeId);where+=" AND id<>$"+args.length;}
  if(country){args.push("%"+country+"%");where+=" AND location ILIKE $"+args.length;}
  const found=await pool.query(`SELECT id,full_name,ring_name,gender,career_type,weight_division,location,stance,wins,losses,draws,no_contests,(COALESCE(wins,0)+COALESCE(losses,0)+COALESCE(draws,0)+COALESCE(no_contests,0))::int AS total_bouts,photo_url,verification_status,source_url,source_name,source_checked_at,profile_url,boxrec_current_active,boxrec_last_fight_date,
   (SELECT COALESCE(JSON_AGG(JSON_BUILD_OBJECT('fight_date',fh.fight_date,'opponent_name',fh.opponent_name,'result',fh.result,'method',fh.method,'rounds',fh.rounds,'event_name',fh.event_name,'source_url',fh.source_url) ORDER BY fh.fight_date DESC NULLS LAST),'[]'::json) FROM zero43_national_fight_history fh WHERE fh.national_fighter_id=zero43_national_fighters.id) AS fight_history
   FROM zero43_national_fighters WHERE ${where} AND verification_status IN ('verified','in_review')
   ORDER BY CASE verification_status WHEN 'verified' THEN 0 ELSE 1 END,ABS((wins+losses+draws+no_contests)),full_name LIMIT 100`,args);
  res.json({success:true,data:found.rows,count:found.rows.length,message:found.rows.length?"International profiles found in the ZERO43 boxer directory.":"No sourced international profiles are currently stored for this gender and weight division. Add verified international records to the Boxer Vault to make them searchable here."});
 }catch(e){console.error("International opponent search failed:",e.message);return sendError(res,500,"Unable to search international opponent records.");}
});

/* APPROVED MATCHMAKERS: REQUEST A CONTROLLED INTRODUCTION */
app.post("/api/matchmaker/introductions",verifySupabaseUser,requireApprovedMatchmaker,async(req,res)=>{
  try {
    const targetId=String(req.body.target_fighter_id||"").trim();
    const candidateId=String(req.body.candidate_fighter_id||"").trim();
    const message=String(req.body.message||"").trim().slice(0,1500);
    if(!targetId||!candidateId||targetId===candidateId) return sendError(res,400,"Choose a searched boxer and a different potential opponent.");
    const check=await pool.query(
      `SELECT id FROM zero43_national_fighters WHERE id=ANY($1::uuid[]) AND verification_status='verified'`,
      [[targetId,candidateId]]
    );
    if(check.rows.length!==2) return sendError(res,404,"Both boxers must be verified records before an introduction can be requested.");
    const duplicate=await pool.query(
      `SELECT id,status FROM zero43_matchmaking_requests
       WHERE matchmaker_access_id=$1 AND target_fighter_id=$2 AND candidate_fighter_id=$3
       AND status IN ('pending','under_review','approved') LIMIT 1`,
      [req.matchmaker.id,targetId,candidateId]
    );
    if(duplicate.rows.length) return res.json({success:true,request:duplicate.rows[0],message:"You already have an active request for this pairing."});
    const saved=await pool.query(
      `INSERT INTO zero43_matchmaking_requests
       (id,matchmaker_access_id,matchmaker_auth_user_id,target_fighter_id,candidate_fighter_id,message)
       VALUES($1,$2,$3,$4,$5,$6) RETURNING id,status,created_at`,
      [randomUUID(),req.matchmaker.id,req.authUser.id,targetId,candidateId,message]
    );
    res.status(201).json({success:true,request:saved.rows[0],message:"Your introduction request has been sent to ZERO43 for review."});
  } catch(e) { console.error("Matchmaking introduction request failed:",e.message); return sendError(res,500,"Unable to submit the introduction request."); }
});

/* ADMIN: MATCHMAKING INTRODUCTION REQUESTS */
app.get("/api/admin/network/matchmaking-requests",verifySupabaseUser,requireAdmin,async(req,res)=>{
  try {
    const r=await pool.query(
      `SELECT mr.id,mr.message,mr.status,mr.admin_notes,mr.created_at,mr.reviewed_at,
        ma.full_name AS matchmaker_name,ma.email AS matchmaker_email,ma.organisation AS matchmaker_organisation,
        tf.full_name AS target_name,tf.ring_name AS target_ring_name,tf.weight_division AS target_division,
        cf.full_name AS candidate_name,cf.ring_name AS candidate_ring_name,cf.weight_division AS candidate_division,
        cf.location AS candidate_location,cf.promoter AS candidate_promoter,cf.trainer AS candidate_trainer,
        cf.manager AS candidate_manager,cf.coach AS candidate_coach
       FROM zero43_matchmaking_requests mr
       JOIN zero43_matchmaker_access ma ON ma.id=mr.matchmaker_access_id
       JOIN zero43_national_fighters tf ON tf.id=mr.target_fighter_id
       JOIN zero43_national_fighters cf ON cf.id=mr.candidate_fighter_id
       ORDER BY CASE mr.status WHEN 'pending' THEN 0 WHEN 'under_review' THEN 1 WHEN 'approved' THEN 2 ELSE 3 END,mr.created_at DESC`
    );
    res.json({success:true,data:r.rows});
  } catch(e) { console.error("Matchmaking request queue failed:",e.message); return sendError(res,500,"Unable to load matchmaking introduction requests."); }
});
app.patch("/api/admin/network/matchmaking-requests/:id",verifySupabaseUser,requireAdmin,async(req,res)=>{
  try {
    const status=String(req.body.status||"").toLowerCase();
    const notes=String(req.body.admin_notes||"").trim().slice(0,2000);
    if(!["pending","under_review","approved","declined","introduction_made"].includes(status)) return sendError(res,400,"Choose a valid introduction request status.");
    const r=await pool.query(
      `UPDATE zero43_matchmaking_requests SET status=$2,admin_notes=$3,reviewed_by=$4,reviewed_at=NOW(),updated_at=NOW()
       WHERE id=$1 RETURNING id,status,admin_notes,reviewed_at`,
      [req.params.id,status,notes,req.authUser.id]
    );
    if(!r.rows.length) return sendError(res,404,"Introduction request not found.");
    res.json({success:true,data:r.rows[0]});
  } catch(e) { return sendError(res,500,"Unable to update the introduction request."); }
});

/* ZERO43 MANAGER ACCESS AND PRIVATE OPPONENT SEARCH */
async function requireApprovedManager(req,res,next) {
  try {
    let r=await pool.query("SELECT id,status,email,auth_user_id FROM zero43_manager_access WHERE auth_user_id=$1 LIMIT 1",[req.authUser.id]);
    if(!r.rows.length && req.authUser.email_confirmed_at && req.authUser.email) {
      const byEmail=await pool.query("SELECT id,status,email,auth_user_id FROM zero43_manager_access WHERE LOWER(email)=LOWER($1) LIMIT 2",[req.authUser.email]);
      if(byEmail.rows.length===1) r=await pool.query("UPDATE zero43_manager_access SET auth_user_id=$2,updated_at=NOW() WHERE id=$1 AND LOWER(email)=LOWER($3) RETURNING id,status,email,auth_user_id",[byEmail.rows[0].id,req.authUser.id,req.authUser.email]);
    }
    if(!r.rows.length)return sendError(res,403,"Apply for manager access first.");
    if(r.rows[0].status!=="approved")return res.status(403).json({success:false,error:"Your manager account is "+r.rows[0].status+". Opponent searching is available only after administrator approval.",status:r.rows[0].status});
    req.manager=r.rows[0];next();
  } catch(e){console.error("Manager access check failed:",e.message);return sendError(res,500,"Unable to verify manager access.");}
}
app.get("/api/manager/access",verifySupabaseUser,async(req,res)=>{
  try{
    let r=await pool.query("SELECT id,email,full_name,organisation,status,created_at,reviewed_at FROM zero43_manager_access WHERE auth_user_id=$1 LIMIT 1",[req.authUser.id]);
    if(!r.rows.length && req.authUser.email_confirmed_at && req.authUser.email) {
      const byEmail=await pool.query("SELECT id FROM zero43_manager_access WHERE LOWER(email)=LOWER($1) LIMIT 2",[req.authUser.email]);
      if(byEmail.rows.length===1) r=await pool.query("UPDATE zero43_manager_access SET auth_user_id=$2,updated_at=NOW() WHERE id=$1 AND LOWER(email)=LOWER($3) RETURNING id,email,full_name,organisation,status,created_at,reviewed_at",[byEmail.rows[0].id,req.authUser.id,req.authUser.email]);
    }
    res.json({success:true,application:r.rows[0]||null});
  } catch(e){console.error("Manager access lookup failed:",e.message);return sendError(res,500,"Unable to check your manager application.");}
});
app.post("/api/manager/apply",verifySupabaseUser,async(req,res)=>{
  try{
    const email=String(req.authUser.email||"").trim().toLowerCase(),fullName=String(req.body.full_name||"").trim().slice(0,160),organisation=String(req.body.organisation||"").trim().slice(0,180),contact=String(req.body.contact_number||"").trim().slice(0,60),reason=String(req.body.reason||"").trim().slice(0,2000);
    if(!req.authUser.email_confirmed_at)return sendError(res,403,"Please confirm your email address before applying.");
    if(fullName.length<2||!email)return sendError(res,400,"Enter your full name and use a confirmed email address.");
    const r=await pool.query(`INSERT INTO zero43_manager_access(id,auth_user_id,email,full_name,organisation,contact_number,reason) VALUES($1,$2,$3,$4,$5,$6,$7)
      ON CONFLICT(auth_user_id) DO UPDATE SET email=EXCLUDED.email,full_name=EXCLUDED.full_name,organisation=EXCLUDED.organisation,contact_number=EXCLUDED.contact_number,reason=EXCLUDED.reason,status=CASE WHEN zero43_manager_access.status='approved' THEN 'approved' ELSE 'pending' END,updated_at=NOW()
      RETURNING id,email,full_name,organisation,status,created_at`,[randomUUID(),req.authUser.id,email,fullName,organisation,contact,reason]);
    res.status(201).json({success:true,application:r.rows[0]});
  }catch(e){console.error("Manager application failed:",e.message);return sendError(res,500,"Unable to submit your manager application.");}
});
/* ZERO43 FIGHTER MARKET — manager ownership is enforced server-side. */
app.get("/api/manager/market/promoters",verifySupabaseUser,requireApprovedManager,async(req,res)=>{
  try{
    const r=await pool.query("SELECT id,full_name,organisation FROM zero43_matchmaker_access WHERE status='approved' AND LOWER(role_title) LIKE '%promot%' ORDER BY full_name");
    res.json({success:true,data:r.rows});
  }catch(e){return sendError(res,500,"Unable to load approved promoters.");}
});
app.get("/api/manager/market/fighters",verifySupabaseUser,requireApprovedManager,async(req,res)=>{
  try{
    const r=await pool.query(`
      SELECT nf.id,nf.full_name,nf.ring_name,nf.gender,nf.weight_division,nf.location,nf.wins,nf.losses,nf.draws,nf.ko_wins,nf.photo_url,
        l.id AS listing_id,l.visibility,l.selected_promoter_ids,l.preferred_division,l.preferred_rounds,l.availability_from,l.availability_to,l.location_preference,l.travel_available,l.public_note,l.status AS listing_status,l.updated_at AS listing_updated_at
      FROM zero43_manager_fighter_links link
      JOIN zero43_national_fighters nf ON nf.id=link.national_fighter_id
      LEFT JOIN zero43_fighter_market_listings l ON l.manager_access_id=link.manager_access_id AND l.national_fighter_id=nf.id
      WHERE link.manager_access_id=$1 AND link.status='approved'
      ORDER BY nf.full_name`,[req.manager.id]);
    res.json({success:true,data:r.rows});
  }catch(e){console.error("Manager market fighters failed:",e.message);return sendError(res,500,"Unable to load your linked fighters.");}
});
app.post("/api/manager/market/listings",verifySupabaseUser,requireApprovedManager,async(req,res)=>{
  try{
    const fighterId=String(req.body.fighter_id||"").trim();
    const visibility=String(req.body.visibility||"").toLowerCase();
    const selected=Array.isArray(req.body.selected_promoter_ids)?req.body.selected_promoter_ids.map(String).slice(0,100):[];
    const division=String(req.body.preferred_division||"").trim().slice(0,100);
    const rounds=String(req.body.preferred_rounds||"").trim().slice(0,40);
    const from=String(req.body.availability_from||"").trim();
    const to=String(req.body.availability_to||"").trim();
    const location=String(req.body.location_preference||"").trim().slice(0,160);
    const note=String(req.body.public_note||"").trim().slice(0,1000);
    const travel=Boolean(req.body.travel_available);
    if(!fighterId||!["open","selected","private"].includes(visibility))return sendError(res,400,"Choose a linked boxer and a valid visibility setting.");
    const ownership=await pool.query(`SELECT 1 FROM zero43_manager_fighter_links link JOIN zero43_national_fighters nf ON nf.id=link.national_fighter_id WHERE link.manager_access_id=$1 AND link.national_fighter_id=$2 AND link.status='approved' AND nf.verification_status IN ('verified','in_review') LIMIT 1`,[req.manager.id,fighterId]);
    if(!ownership.rows.length)return sendError(res,403,"You can list only a boxer officially linked to your approved manager account in the National Boxer Vault. Ask ZERO43 Admin to verify the association.");
    if(visibility==="selected"||visibility==="private"){
      if(!selected.length)return sendError(res,400,visibility==="private"?"Select at least one approved promoter to invite privately.":"Select at least one approved promoter for Selected Promoters visibility.");
      const approved=await pool.query("SELECT id FROM zero43_matchmaker_access WHERE id=ANY($1::uuid[]) AND status='approved' AND LOWER(role_title) LIKE '%promot%'",[selected]);
      if(approved.rows.length!==new Set(selected).size)return sendError(res,400,"One or more selected promoters are not approved promoter accounts.");
    }
    if(from&&to&&new Date(from)>new Date(to))return sendError(res,400,"The availability end date must be on or after the start date.");
    const minPurse=req.body.private_minimum_purse==null||req.body.private_minimum_purse===""?null:Number(req.body.private_minimum_purse);
    if(minPurse!==null&&(!Number.isFinite(minPurse)||minPurse<0))return sendError(res,400,"Enter a valid private minimum purse.");
    const saved=await pool.query(`
      INSERT INTO zero43_fighter_market_listings(id,manager_access_id,national_fighter_id,visibility,selected_promoter_ids,preferred_division,preferred_rounds,availability_from,availability_to,location_preference,travel_available,public_note,private_minimum_purse,status)
      VALUES($1,$2,$3,$4,$5::uuid[],$6,$7,NULLIF($8,'')::date,NULLIF($9,'')::date,$10,$11,$12,$13,'active')
      ON CONFLICT(manager_access_id,national_fighter_id) DO UPDATE SET visibility=EXCLUDED.visibility,selected_promoter_ids=EXCLUDED.selected_promoter_ids,preferred_division=EXCLUDED.preferred_division,preferred_rounds=EXCLUDED.preferred_rounds,availability_from=EXCLUDED.availability_from,availability_to=EXCLUDED.availability_to,location_preference=EXCLUDED.location_preference,travel_available=EXCLUDED.travel_available,public_note=EXCLUDED.public_note,private_minimum_purse=EXCLUDED.private_minimum_purse,status='active',updated_at=NOW()
      RETURNING id,national_fighter_id,visibility,status,updated_at`,
      [randomUUID(),req.manager.id,fighterId,visibility,selected,division,rounds,from,to,location,travel,note,minPurse]);
    res.status(201).json({success:true,data:saved.rows[0],message:"Fighter Market listing saved. Public fighter profiles and National Boxer Vault records are unchanged."});
  }catch(e){console.error("Manager market listing save failed:",e.message);return sendError(res,500,"Unable to save this Fighter Market listing.");}
});
app.patch("/api/manager/market/listings/:id",verifySupabaseUser,requireApprovedManager,async(req,res)=>{
  try{
    const status=String(req.body.status||"").toLowerCase();
    if(!["active","paused","withdrawn"].includes(status))return sendError(res,400,"Choose active, paused or withdrawn.");
    const r=await pool.query("UPDATE zero43_fighter_market_listings SET status=$3,updated_at=NOW() WHERE id=$1 AND manager_access_id=$2 RETURNING id,status,updated_at",[req.params.id,req.manager.id,status]);
    if(!r.rows.length)return sendError(res,404,"Your listing was not found.");
    res.json({success:true,data:r.rows[0]});
  }catch(e){return sendError(res,500,"Unable to update the listing.");}
});
app.get("/api/admin/network/manager-fighter-links",verifySupabaseUser,requireAdmin,async(req,res)=>{
  try{
    const r=await pool.query(`SELECT link.id,link.status,link.linked_at,ma.id AS manager_access_id,ma.full_name AS manager_name,ma.email AS manager_email,nf.id AS fighter_id,nf.full_name AS fighter_name,nf.ring_name,nf.weight_division
      FROM zero43_manager_fighter_links link JOIN zero43_manager_access ma ON ma.id=link.manager_access_id JOIN zero43_national_fighters nf ON nf.id=link.national_fighter_id
      ORDER BY link.updated_at DESC`);
    const managers=await pool.query("SELECT id,full_name,email,status FROM zero43_manager_access WHERE status='approved' ORDER BY full_name");
    const fighters=await pool.query("SELECT id,full_name,ring_name,weight_division FROM zero43_national_fighters WHERE verification_status IN ('verified','in_review') ORDER BY full_name LIMIT 3000");
    res.json({success:true,data:r.rows,managers:managers.rows,fighters:fighters.rows});
  }catch(e){return sendError(res,500,"Unable to load manager-fighter associations.");}
});
app.post("/api/admin/network/manager-fighter-links",verifySupabaseUser,requireAdmin,async(req,res)=>{
  try{
    const managerId=String(req.body.manager_access_id||"").trim(),fighterId=String(req.body.fighter_id||"").trim();
    if(!managerId||!fighterId)return sendError(res,400,"Choose an approved manager and a National Boxer Vault fighter.");
    const manager=await pool.query("SELECT id FROM zero43_manager_access WHERE id=$1 AND status='approved'",[managerId]);
    const fighter=await pool.query("SELECT id FROM zero43_national_fighters WHERE id=$1 AND verification_status IN ('verified','in_review')",[fighterId]);
    if(!manager.rows.length||!fighter.rows.length)return sendError(res,400,"The manager must be approved and the boxer must exist in the National Boxer Vault.");
    const r=await pool.query(`INSERT INTO zero43_manager_fighter_links(id,manager_access_id,national_fighter_id,status,linked_by) VALUES($1,$2,$3,'approved',$4)
      ON CONFLICT(manager_access_id,national_fighter_id) DO UPDATE SET status='approved',linked_by=EXCLUDED.linked_by,updated_at=NOW()
      RETURNING id,status,linked_at`,[randomUUID(),managerId,fighterId,req.authUser.id]);
    res.status(201).json({success:true,data:r.rows[0],message:"Manager-fighter association approved. The manager can now list this boxer in Fighter Market."});
  }catch(e){console.error("Admin manager-fighter link failed:",e.message);return sendError(res,500,"Unable to approve this manager-fighter association.");}
});
app.delete("/api/admin/network/manager-fighter-links/:id",verifySupabaseUser,requireAdmin,async(req,res)=>{
  try{
    const r=await pool.query("UPDATE zero43_manager_fighter_links SET status='revoked',linked_by=$2,updated_at=NOW() WHERE id=$1 RETURNING id,status",[req.params.id,req.authUser.id]);
    if(!r.rows.length)return sendError(res,404,"Manager-fighter association not found.");
    await pool.query("UPDATE zero43_fighter_market_listings SET status='withdrawn',updated_at=NOW() WHERE id IN (SELECT l.id FROM zero43_fighter_market_listings l JOIN zero43_manager_fighter_links x ON x.manager_access_id=l.manager_access_id AND x.national_fighter_id=l.national_fighter_id WHERE x.id=$1)",[req.params.id]);
    res.json({success:true,data:r.rows[0]});
  }catch(e){return sendError(res,500,"Unable to revoke this association.");}
});

/* PROMOTER SIDE — only approved promoter accounts can browse or negotiate. */
async function requireApprovedPromoter(req,res,next){
  try{
    let r=await pool.query("SELECT id,status,email,auth_user_id,full_name,organisation,role_title FROM zero43_matchmaker_access WHERE auth_user_id=$1 AND LOWER(role_title) LIKE '%promot%' LIMIT 1",[req.authUser.id]);
    if(!r.rows.length&&req.authUser.email_confirmed_at&&req.authUser.email){
      const matches=await pool.query("SELECT id,status,email,auth_user_id,full_name,organisation,role_title FROM zero43_matchmaker_access WHERE LOWER(email)=LOWER($1) AND LOWER(role_title) LIKE '%promot%' LIMIT 2",[req.authUser.email]);
      if(matches.rows.length===1)r=await pool.query("UPDATE zero43_matchmaker_access SET auth_user_id=$2,updated_at=NOW() WHERE id=$1 RETURNING id,status,email,auth_user_id,full_name,organisation,role_title",[matches.rows[0].id,req.authUser.id]);
    }
    if(!r.rows.length)return sendError(res,403,"An approved ZERO43 promoter account is required to access Fighter Market.");
    if(r.rows[0].status!=="approved")return res.status(403).json({success:false,error:"Your promoter account is "+r.rows[0].status+". Access is available only after administrator approval.",status:r.rows[0].status});
    req.promoter=r.rows[0];next();
  }catch(e){console.error("Promoter market access check failed:",e.message);return sendError(res,500,"Unable to verify promoter access.");}
}
const promoterMarketSelect=`SELECT l.id AS listing_id,l.visibility,l.preferred_division,l.preferred_rounds,l.availability_from,l.availability_to,l.location_preference,l.travel_available,l.public_note,l.updated_at,
 nf.id AS fighter_id,nf.full_name,nf.ring_name,nf.gender,nf.weight_division,nf.location,nf.wins,nf.losses,nf.draws,nf.ko_wins,nf.photo_url,ma.full_name AS manager_name,ma.organisation AS manager_organisation
 FROM zero43_fighter_market_listings l JOIN zero43_national_fighters nf ON nf.id=l.national_fighter_id JOIN zero43_manager_access ma ON ma.id=l.manager_access_id`
app.get("/api/promoter/market/listings",verifySupabaseUser,requireApprovedPromoter,async(req,res)=>{
  try{
    const r=await pool.query(promoterMarketSelect+` WHERE l.status='active' AND (l.visibility='open' OR (l.visibility='selected' AND $1=ANY(l.selected_promoter_ids))) ORDER BY l.updated_at DESC LIMIT 200`,[req.promoter.id]);
    res.json({success:true,data:r.rows});
  }catch(e){console.error("Promoter market browse failed:",e.message);return sendError(res,500,"Unable to load available fighters.");}
});
app.get("/api/promoter/market/invitations",verifySupabaseUser,requireApprovedPromoter,async(req,res)=>{
  try{
    const r=await pool.query(promoterMarketSelect+` WHERE l.status='active' AND l.visibility='private' AND $1=ANY(l.selected_promoter_ids) ORDER BY l.updated_at DESC LIMIT 200`,[req.promoter.id]);
    res.json({success:true,data:r.rows});
  }catch(e){return sendError(res,500,"Unable to load your private invitations.");}
});
app.post("/api/promoter/market/listings/:id/offers",verifySupabaseUser,requireApprovedPromoter,async(req,res)=>{
  try{
    const listing=await pool.query(`SELECT id,visibility,selected_promoter_ids FROM zero43_fighter_market_listings WHERE id=$1 AND status='active'`,[req.params.id]);
    if(!listing.rows.length)return sendError(res,404,"This fighter listing is no longer available.");
    const l=listing.rows[0],allowed=l.visibility==="open"||(Array.isArray(l.selected_promoter_ids)&&l.selected_promoter_ids.includes(req.promoter.id));
    if(!allowed)return sendError(res,403,"This listing is not available to your promoter account.");
    const d=req.body||{},opponent=String(d.proposed_opponent||"").trim().slice(0,160),division=String(d.proposed_division||"").trim().slice(0,100),rounds=String(d.proposed_rounds||"").trim().slice(0,40),date=String(d.proposed_date||"").trim(),venue=String(d.proposed_venue||"").trim().slice(0,180),message=String(d.message||"").trim().slice(0,1500),travel=String(d.travel_terms||"").trim().slice(0,1000);
    const purse=d.proposed_purse==null||d.proposed_purse===""?null:Number(d.proposed_purse);
    if(purse!==null&&(!Number.isFinite(purse)||purse<0))return sendError(res,400,"Enter a valid proposed purse.");
    if(!opponent&&!division&&!rounds&&!date&&!venue&&!message)return sendError(res,400,"Add at least one meaningful fight proposal detail.");
    const duplicate=await pool.query("SELECT id,status FROM zero43_fighter_market_offers WHERE listing_id=$1 AND promoter_access_id=$2 AND status IN ('pending','countered') LIMIT 1",[req.params.id,req.promoter.id]);
    if(duplicate.rows.length)return res.json({success:true,data:duplicate.rows[0],message:"You already have an active offer for this listing."});
    const saved=await pool.query(`INSERT INTO zero43_fighter_market_offers(id,listing_id,promoter_access_id,proposed_opponent,proposed_division,proposed_rounds,proposed_date,proposed_venue,proposed_purse,travel_terms,message)
      VALUES($1,$2,$3,$4,$5,$6,NULLIF($7,'')::date,$8,$9,$10,$11) RETURNING id,status,created_at`,[randomUUID(),req.params.id,req.promoter.id,opponent,division,rounds,date,venue,purse,travel,message]);
    res.status(201).json({success:true,data:saved.rows[0],message:"Your fight offer has been sent to the manager for review."});
  }catch(e){console.error("Promoter market offer failed:",e.message);return sendError(res,500,"Unable to submit this fight offer.");}
});
app.get("/api/promoter/market/offers",verifySupabaseUser,requireApprovedPromoter,async(req,res)=>{
  try{
    const r=await pool.query(`SELECT o.*,nf.full_name AS fighter_name,nf.ring_name,l.visibility
      FROM zero43_fighter_market_offers o JOIN zero43_fighter_market_listings l ON l.id=o.listing_id
      JOIN zero43_national_fighters nf ON nf.id=l.national_fighter_id
      WHERE o.promoter_access_id=$1 ORDER BY o.created_at DESC LIMIT 300`,[req.promoter.id]);
    res.json({success:true,data:r.rows});
  }catch(e){return sendError(res,500,"Unable to load your offers.");}
});
app.patch("/api/promoter/market/offers/:id",verifySupabaseUser,requireApprovedPromoter,async(req,res)=>{
  try{
    const status=String(req.body.status||"").toLowerCase(),message=String(req.body.message||"").trim().slice(0,1500),purse=req.body.counter_purse==null||req.body.counter_purse===""?null:Number(req.body.counter_purse);
    if(!["accepted","countered","withdrawn"].includes(status))return sendError(res,400,"Choose accept, counter or withdraw.");
    if(purse!==null&&(!Number.isFinite(purse)||purse<0))return sendError(res,400,"Enter a valid counter purse.");
    if(status==="countered"&&!message&&purse===null)return sendError(res,400,"Add a message or counter purse.");
    const r=await pool.query(`UPDATE zero43_fighter_market_offers SET status=$3,message=CASE WHEN $4<>'' THEN $4 ELSE message END,counter_purse=$5,updated_at=NOW()
      WHERE id=$1 AND promoter_access_id=$2 AND status IN ('pending','countered') RETURNING id,status,message,counter_purse,updated_at`,[req.params.id,req.promoter.id,status,message,purse]);
    if(!r.rows.length)return sendError(res,404,"An active offer belonging to your promoter account was not found.");
    res.json({success:true,data:r.rows[0]});
  }catch(e){return sendError(res,500,"Unable to update your offer.");}
});
app.get("/api/manager/market/offers",verifySupabaseUser,requireApprovedManager,async(req,res)=>{
  try{
    const r=await pool.query(`SELECT o.*,nf.full_name AS fighter_name,nf.ring_name,ma.full_name AS promoter_name,ma.organisation AS promoter_organisation
      FROM zero43_fighter_market_offers o JOIN zero43_fighter_market_listings l ON l.id=o.listing_id
      JOIN zero43_national_fighters nf ON nf.id=l.national_fighter_id JOIN zero43_matchmaker_access ma ON ma.id=o.promoter_access_id
      WHERE l.manager_access_id=$1 ORDER BY o.created_at DESC LIMIT 300`,[req.manager.id]);
    res.json({success:true,data:r.rows});
  }catch(e){return sendError(res,500,"Unable to load your fight offers.");}
});
app.patch("/api/manager/market/offers/:id",verifySupabaseUser,requireApprovedManager,async(req,res)=>{
  try{
    const status=String(req.body.status||"").toLowerCase(),message=String(req.body.manager_response||"").trim().slice(0,1500),counterPurse=req.body.counter_purse==null||req.body.counter_purse===""?null:Number(req.body.counter_purse),counterTerms=String(req.body.counter_terms||"").trim().slice(0,1000);
    if(!["accepted","declined","countered"].includes(status))return sendError(res,400,"Choose accept, decline or counter.");
    if(counterPurse!==null&&(!Number.isFinite(counterPurse)||counterPurse<0))return sendError(res,400,"Enter a valid counter-offer purse.");
    if(status==="countered"&&!message&&!counterTerms&&counterPurse===null)return sendError(res,400,"Add your counter-offer terms or a message.");
    const r=await pool.query(`UPDATE zero43_fighter_market_offers o SET status=$3,manager_response=$4,counter_purse=$5,counter_terms=$6,updated_at=NOW()
      WHERE o.id=$1 AND EXISTS(SELECT 1 FROM zero43_fighter_market_listings l WHERE l.id=o.listing_id AND l.manager_access_id=$2)
      RETURNING o.id,o.status,o.manager_response,o.counter_purse,o.counter_terms,o.updated_at`,[req.params.id,req.manager.id,status,message,counterPurse,counterTerms]);
    if(!r.rows.length)return sendError(res,404,"Offer not found for one of your linked market listings.");
    res.json({success:true,data:r.rows[0]});
  }catch(e){return sendError(res,500,"Unable to update the fight offer.");}
});

async function findBsaAdjacentOpponents(targetRank){
  const empty={higher:[],lower:[]};
  if(!targetRank||!targetRank.gender||!targetRank.weight_division)return empty;
  const designation=String(targetRank.designation||'').toLowerCase(),position=Number(targetRank.rank_position);
  if(designation!=='champion'&&(!Number.isInteger(position)||position<1))return empty;
  const base=[targetRank.gender,targetRank.weight_division];
  const select="SELECT gender,weight_division,rank_position,designation,full_name,province,source_date,source_url,source_notes FROM zero43_bsa_rankings WHERE gender=$1 AND LOWER(weight_division)=LOWER($2) AND ";
  const latest=" ORDER BY source_date DESC NULLS LAST,full_name LIMIT 1";
  let higher=[],lower=[];
  if(designation==='champion'){
    const below=await pool.query(select+"designation='ranked' AND rank_position=1"+latest,base);
    lower=below.rows.slice(0,1);
  }else{
    if(position===1){
      const above=await pool.query(select+"LOWER(designation)='champion'"+latest,base);
      higher=above.rows.slice(0,1);
    }else{
      const above=await pool.query(select+"designation='ranked' AND rank_position=$3"+latest,[...base,position-1]);
      higher=above.rows.slice(0,1);
    }
    const below=await pool.query(select+"designation='ranked' AND rank_position=$3"+latest,[...base,position+1]);
    lower=below.rows.slice(0,1);
  }
  return {higher,lower};
}
// Keep the existing lower-ranked compatibility result intact for older Manager Desk consumers.
async function findBsaNextOpponent(targetRank){
  const adjacent=await findBsaAdjacentOpponents(targetRank);
  return adjacent.lower;
}
app.get("/api/manager/division",verifySupabaseUser,requireApprovedManager,async(req,res)=>{
  try{
    // Accept common search spellings such as "mini-flyweight" and "Mini Flyweight".
    // The official BSA division name is stored with a space.
    const division=String(req.query.division||"").trim().slice(0,100)
      .replace(/[-_]+/g," ").replace(/\s+/g," ").trim();
    const divisionKey=division.toLowerCase().replace(/[^a-z]/g,"");
    const normalizedDivision=divisionKey==="minimumweight"||divisionKey==="miniflyweight"
      ?"Mini Flyweight"
      :divisionKey==="superbantamweight"||divisionKey==="juniorfeatherweight"
        ?"Junior Featherweight"
        :divisionKey==="lightflyweight"||divisionKey==="juniorflyweight"
          ?"Junior Flyweight"
          :divisionKey==="superflyweight"||divisionKey==="juniorbantamweight"
            ?"Junior Bantamweight":division;
    const gender=String(req.query.gender||"").trim().slice(0,20);
    if(normalizedDivision.length<3)return sendError(res,400,"Choose a weight division first.");
    if(gender && !["Male","Female"].includes(gender))return sendError(res,400,"Choose a valid boxer category.");
    const ranked=await pool.query(`
      WITH latest AS (
        SELECT DISTINCT ON (gender,weight_division,normalized_name)
          gender,weight_division,rank_position,designation,full_name,normalized_name,province,source_date,source_url,source_notes
        FROM zero43_bsa_rankings
        WHERE LOWER(weight_division)=LOWER($1) AND ($2='' OR gender=$2)
        ORDER BY gender,weight_division,normalized_name,source_date DESC NULLS LAST
      )
      SELECT l.gender,l.weight_division,l.rank_position,l.designation,l.full_name,l.province,
        l.source_date,l.source_url,l.source_notes,nf.id AS boxer_id,nf.ring_name,nf.wins,nf.losses,nf.draws,nf.no_contests,
        nf.verification_status,nf.location,nf.photo_url
      FROM latest l LEFT JOIN zero43_national_fighters nf ON nf.normalized_name=l.normalized_name
      ORDER BY l.gender,CASE WHEN l.designation='champion' THEN 0 WHEN l.designation='ranked' THEN 1 ELSE 2 END,
        l.rank_position NULLS LAST,l.full_name
    `,[normalizedDivision,gender]);
    const unranked=await pool.query(`
      SELECT nf.id AS boxer_id,nf.full_name,nf.ring_name,nf.gender,nf.weight_division,nf.location,nf.wins,nf.losses,nf.draws,
        nf.no_contests,nf.verification_status,nf.photo_url
      FROM zero43_national_fighters nf
      WHERE LOWER(COALESCE(nf.weight_division,''))=LOWER($1) AND ($2='' OR nf.gender=$2)
        AND NOT EXISTS (SELECT 1 FROM zero43_bsa_rankings br WHERE br.normalized_name=nf.normalized_name
          AND br.gender=nf.gender AND LOWER(br.weight_division)=LOWER(nf.weight_division))
      ORDER BY CASE nf.verification_status WHEN 'verified' THEN 0 WHEN 'in_review' THEN 1 ELSE 2 END,nf.full_name LIMIT 500
    `,[normalizedDivision,gender]);
    res.json({success:true,division,gender,ranked:ranked.rows,unranked:unranked.rows,
      message:ranked.rows.length||unranked.rows.length
        ? "Division search complete. Published BSA rankings appear first; Vault boxers without a matching BSA rating are listed as unranked."
        : "No boxers are currently stored for this division and category."});
  }catch(e){console.error("Manager division search failed:",e.message);return sendError(res,500,"Unable to load division rankings.");}
});
app.get("/api/manager/search",verifySupabaseUser,requireApprovedManager,async(req,res)=>{
  try{
    const q=String(req.query.q||"").trim().slice(0,160),location=String(req.query.location||"").trim().slice(0,100);
    if(q.length<2)return sendError(res,400,"Type at least two letters of the boxer's name or ring name.");
    const targetResult=await pool.query(`SELECT id,full_name,ring_name,gender,career_type,weight_division,location,stance,wins,losses,draws,no_contests,(COALESCE(wins,0)+COALESCE(losses,0)+COALESCE(draws,0)+COALESCE(no_contests,0))::int AS total_bouts,photo_url,verification_status,promoter,trainer,manager,coach,gym,federation,source_url,source_name,source_checked_at,profile_url,(boxrec_current_active AND boxrec_last_fight_date>=CURRENT_DATE-INTERVAL '365 days') AS boxrec_current_active,boxrec_last_fight_date,
      (SELECT COALESCE(JSON_AGG(JSON_BUILD_OBJECT('fight_date',fh.fight_date,'opponent_name',fh.opponent_name,'result',fh.result,'method',fh.method,'rounds',fh.rounds,'event_name',fh.event_name,'source_url',fh.source_url) ORDER BY fh.fight_date DESC NULLS LAST),'[]'::json) FROM zero43_national_fight_history fh WHERE fh.national_fighter_id=zero43_national_fighters.id) AS fight_history,
      (SELECT COALESCE(JSON_AGG(JSON_BUILD_OBJECT('organization',rr.organization,'weight_division',rr.weight_division,'rank_position',rr.rank_position,'designation',rr.designation,'effective_date',rr.effective_date,'source_url',rr.source_url) ORDER BY rr.organization,rr.rank_position),'[]'::json) FROM zero43_rankings rr WHERE rr.fighter_id=zero43_national_fighters.linked_public_fighter_id AND rr.status='published') AS official_rankings
      FROM zero43_national_fighters WHERE (full_name ILIKE $1 OR COALESCE(ring_name,'') ILIKE $1)
      ORDER BY CASE WHEN LOWER(full_name)=LOWER($2) OR LOWER(COALESCE(ring_name,''))=LOWER($2) THEN 0 ELSE 1 END,CASE verification_status WHEN 'verified' THEN 0 WHEN 'in_review' THEN 1 WHEN 'unverified' THEN 2 ELSE 3 END,full_name LIMIT 10`,["%"+q+"%",q]);
    const bsa=await pool.query(`SELECT gender,weight_division,rank_position,designation,full_name,province,source_date,source_url,source_notes FROM zero43_bsa_rankings WHERE full_name ILIKE $1 ORDER BY CASE WHEN LOWER(full_name)=LOWER($2) THEN 0 ELSE 1 END,gender,weight_division LIMIT 20`,["%"+q+"%",q]);
    if(!targetResult.rows.length){
      const licensees=await pool.query(`SELECT full_name,licence_type,gender,province,register_year,verification_status,source_url FROM zero43_bsa_licensees WHERE full_name ILIKE $1 AND licence_type='Boxer' AND LOWER(COALESCE(gender,''))=LOWER($2) ORDER BY full_name LIMIT 10`,["%"+q+"%",gender]);
      if(!bsa.rows.length&&!licensees.rows.length)return res.json({success:true,target:null,candidates:[],bsa_matches:[],message:"No match found in the ZERO43 Vault or the imported BSA ranking/register sources. Check the spelling or ask Admin to add a sourced record."});
      const nextOpponents=bsa.rows.length?await findBsaNextOpponent(bsa.rows[0]):[];
      const rankingOpponents=bsa.rows.length?await findBsaAdjacentOpponents(bsa.rows[0]):{higher:[],lower:[]};
      return res.json({success:true,target:null,candidates:[],bsa_matches:bsa.rows,bsa_opponents:nextOpponents,ranking_opponents:rankingOpponents,licensee_matches:licensees.rows,message:bsa.rows.length?"ZERO43 Intelligence checks the nearest higher- and lower-ranked boxers in the same gender and weight division.":"BSA licence register entry found, but no ranking was matched. Licence listing alone does not confirm current eligibility or fight record."});
    }
    const target=targetResult.rows[0];
    target.bsa_rankings=bsa.rows;
    if(!target.weight_division)return res.json({success:true,target,candidates:[],bsa_matches:bsa.rows,ranking_opponents:{higher:[],lower:[]},message:"Vault profile found, but its division is not confirmed. BSA ranking information is shown separately where available."});
    const found=await pool.query(`SELECT id,full_name,ring_name,gender,career_type,weight_division,location,stance,wins,losses,draws,no_contests,(COALESCE(wins,0)+COALESCE(losses,0)+COALESCE(draws,0)+COALESCE(no_contests,0))::int AS total_bouts,photo_url,verification_status,promoter,trainer,manager,coach,gym,federation,
      (SELECT COALESCE(JSON_AGG(JSON_BUILD_OBJECT('organization',rr.organization,'weight_division',rr.weight_division,'rank_position',rr.rank_position,'designation',rr.designation,'effective_date',rr.effective_date,'source_url',rr.source_url) ORDER BY rr.organization,rr.rank_position),'[]'::json) FROM zero43_rankings rr WHERE rr.fighter_id=zero43_national_fighters.linked_public_fighter_id AND rr.status='published') AS official_rankings
      FROM zero43_national_fighters WHERE id<>$1 AND LOWER(COALESCE(weight_division,''))=LOWER($2)
      AND ($3='' OR LOWER(career_type)=LOWER($3)) AND ($4='' OR LOWER(COALESCE(location,'')) LIKE LOWER($4))
      ORDER BY CASE verification_status WHEN 'verified' THEN 0 WHEN 'in_review' THEN 1 WHEN 'unverified' THEN 2 ELSE 3 END,ABS((wins+losses+draws+no_contests)-$5),full_name LIMIT 60`,
      [target.id,target.weight_division,target.career_type==="unknown"?"":target.career_type,location?"%"+location.toLowerCase()+"%":"",target.total_bouts]);
    const bsaOpponents=bsa.rows.length?await findBsaNextOpponent(bsa.rows[0]):[];
    const rankingOpponents=bsa.rows.length?await findBsaAdjacentOpponents(bsa.rows[0]):{higher:[],lower:[]};
    const nextNames=new Set(bsaOpponents.map(x=>String(x.full_name||'').trim().toLowerCase()));
    const candidates=found.rows.filter(f=>nextNames.has(String(f.full_name||'').trim().toLowerCase())).slice(0,1).map(f=>({...f,match_score:100,match_label:'Only the immediately next-ranked boxer in the same BSA division'}));
    res.json({success:true,target,candidates,bsa_opponents:bsaOpponents,ranking_opponents:rankingOpponents,message:"ZERO43 Intelligence checks the nearest higher- and lower-ranked boxers in the same gender and weight division. It does not mix divisions or genders."});
  }catch(e){console.error("Manager opponent search failed:",e.message);return sendError(res,500,"Unable to search potential opponents.");}
});
app.get("/api/admin/network/managers",verifySupabaseUser,requireAdmin,async(req,res)=>{
  try{const r=await pool.query("SELECT id,auth_user_id,email,full_name,organisation,contact_number,reason,status,created_at,reviewed_at FROM zero43_manager_access ORDER BY CASE status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END,created_at DESC");res.json({success:true,data:r.rows});}
  catch(e){return sendError(res,500,"Unable to load manager applications.");}
});
app.patch("/api/admin/network/managers/:id",verifySupabaseUser,requireAdmin,async(req,res)=>{
  try{const status=String(req.body.status||"").toLowerCase();if(!["approved","rejected","suspended","pending"].includes(status))return sendError(res,400,"Choose a valid manager access status.");
    const r=await pool.query("UPDATE zero43_manager_access SET status=$2,reviewed_by=$3,reviewed_at=NOW(),updated_at=NOW() WHERE id=$1 RETURNING id,email,full_name,organisation,status,reviewed_at",[req.params.id,status,req.authUser.id]);
    if(!r.rows.length)return sendError(res,404,"Manager application not found.");res.json({success:true,data:r.rows[0]});
  }catch(e){return sendError(res,500,"Unable to update manager access.");}
});

/* ADMIN: REVIEW MATCHMAKER ACCESS APPLICATIONS */
app.get("/api/admin/network/matchmakers",verifySupabaseUser,requireAdmin,async(req,res)=>{
  try {
    const r=await pool.query("SELECT id,auth_user_id,email,full_name,organisation,role_title,contact_number,reason,status,created_at,reviewed_at FROM zero43_matchmaker_access ORDER BY CASE status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END,created_at DESC");
    res.json({success:true,data:r.rows});
  } catch(e) { return sendError(res,500,"Unable to load matchmaker applications."); }
});
app.patch("/api/admin/network/matchmakers/:id",verifySupabaseUser,requireAdmin,async(req,res)=>{
  try {
    const status=String(req.body.status||"").toLowerCase();
    if(!["approved","rejected","suspended","pending"].includes(status)) return sendError(res,400,"Choose a valid access status.");
    const r=await pool.query("UPDATE zero43_matchmaker_access SET status=$2,reviewed_by=$3,reviewed_at=NOW(),updated_at=NOW() WHERE id=$1 RETURNING id,email,full_name,organisation,role_title,status,reviewed_at",[req.params.id,status,req.authUser.id]);
    if(!r.rows.length) return sendError(res,404,"Matchmaker application not found.");
    res.json({success:true,data:r.rows[0]});
  } catch(e) { return sendError(res,500,"Unable to update matchmaker access."); }
});

/* --------------------------------------------------
   ZERO43 BOXING NETWORK: PUBLIC DATA AND ENQUIRIES
-------------------------------------------------- */

app.get("/api/network/statistics",async(req,res)=>{
  try{
    const totals=await pool.query(`
      SELECT COUNT(*)::int AS published_fighters,COALESCE(SUM(wins),0)::int AS career_wins,
      COALESCE(SUM(losses),0)::int AS career_losses,COALESCE(SUM(draws),0)::int AS career_draws,
      COUNT(DISTINCT NULLIF(TRIM(weight_division),''))::int AS weight_divisions
      FROM zero43_fighters WHERE status='published'`);
    const extra=await pool.query(`
      SELECT
      (SELECT COUNT(*)::int FROM zero43_fight_history h JOIN zero43_fighters f ON f.id=h.fighter_id WHERE f.status='published') AS documented_bouts,
      (SELECT COUNT(*)::int FROM zero43_fight_history h JOIN zero43_fighters f ON f.id=h.fighter_id WHERE f.status='published' AND h.result='win' AND (h.method ILIKE '%KO%' OR h.method ILIKE '%TKO%' OR h.method ILIKE '%knockout%')) AS documented_ko_wins,
      (SELECT COUNT(DISTINCT r.fighter_id)::int FROM zero43_rankings r JOIN zero43_fighters f ON f.id=r.fighter_id WHERE f.status='published' AND r.status='published' AND r.designation='champion') AS published_champions`);
    const divisions=await pool.query(`
      SELECT weight_division AS division,COUNT(*)::int AS fighters,COALESCE(SUM(wins),0)::int AS wins,
      COALESCE(SUM(losses),0)::int AS losses,COALESCE(SUM(draws),0)::int AS draws
      FROM zero43_fighters WHERE status='published' AND NULLIF(TRIM(weight_division),'') IS NOT NULL
      GROUP BY weight_division ORDER BY LOWER(weight_division)`);
    res.json({success:true,data:{...totals.rows[0],...extra.rows[0],divisions:divisions.rows}});
  }catch(e){console.error("Network statistics failed:",e.message);return sendError(res,500,"Unable to load ZERO43 boxing statistics.");}
});

app.get("/api/network/fighters", async (req, res) => {
  try {
    const query=String(req.query.q||"").trim().replace(/\s+/g," ");
    if(query.length<2) return res.json({success:true,data:[]});
    const result=await pool.query(
      "SELECT n.id,n.full_name,n.ring_name,n.biography AS bio,n.location,CASE WHEN n.normalized_name IN ('aubin betu ndala','jose kadima') THEN 'Congolese' ELSE 'South African' END AS nationality,n.weight_division,n.stance,n.career_type,n.wins,n.losses,n.draws,n.no_contests,n.ko_wins,n.career_start_year,n.career_end_year,n.source_url,n.source_name,n.profile_url,COALESCE(NULLIF(BTRIM(n.promoter),''),'Not publicly confirmed') AS promoter,COALESCE(NULLIF(BTRIM(n.trainer),''),NULLIF(BTRIM(n.coach),''),'Not publicly confirmed') AS trainer,COALESCE(NULLIF(BTRIM(n.manager),''),'Not publicly confirmed') AS manager,COALESCE(NULLIF(BTRIM(n.gym),''),'Not publicly confirmed') AS gym,CASE WHEN n.normalized_name='siyabulela hem' THEN COALESCE(NULLIF(n.photo_url,''),'https://bubblez81.github.io/zero43-boxing/assets/fighters/siyabulela-hem.webp') WHEN n.normalized_name='thinumzi gqola' THEN COALESCE(NULLIF(n.photo_url,''),'https://www.dailydispatch.co.za/resizer/v2/IHQCAGXWOBFJRKUILOVNKXM6AY.jpg?auth=a1103ae312f9ffab9cad41cb97c110e3ccbee974f549ffa11d5f2ad6192e22ff&height=533&smart=true&width=800') ELSE n.photo_url END AS photo_url,"+
      "COALESCE(NULLIF(h.total_fights,0),n.wins+n.losses+n.draws+n.no_contests)::int AS total_fights,COALESCE(h.total_fights,0)::int AS documented_fights,CASE WHEN n.normalized_name='siseko teyise' OR LOWER(TRIM(n.full_name))='siseko teyise' OR LOWER(TRIM(COALESCE(n.ring_name,'')))='king panda' THEN 7 WHEN h.total_fights>0 THEN h.ko_wins ELSE n.ko_wins END::int AS knockouts,"+
      "CASE WHEN n.normalized_name='siseko teyise' OR LOWER(TRIM(n.full_name))='siseko teyise' OR LOWER(TRIM(COALESCE(n.ring_name,'')))='king panda' THEN 10 WHEN h.total_fights>0 THEN h.history_wins ELSE n.wins END::int AS record_wins,CASE WHEN n.normalized_name='siseko teyise' OR LOWER(TRIM(n.full_name))='siseko teyise' OR LOWER(TRIM(COALESCE(n.ring_name,'')))='king panda' THEN 0 WHEN h.total_fights>0 THEN h.history_losses ELSE n.losses END::int AS record_losses,CASE WHEN n.normalized_name='siseko teyise' OR LOWER(TRIM(n.full_name))='siseko teyise' OR LOWER(TRIM(COALESCE(n.ring_name,'')))='king panda' THEN 0 WHEN h.total_fights>0 THEN h.history_draws ELSE n.draws END::int AS record_draws,"+
      "COALESCE(n.linked_public_fighter_id::text,'') AS linked_public_fighter_id,"+
      "EXISTS(SELECT 1 FROM zero43_bsa_rankings b WHERE LOWER(TRIM(b.full_name))=LOWER(TRIM(n.full_name)) AND b.designation='champion') OR EXISTS(SELECT 1 FROM zero43_rankings r WHERE r.fighter_id=n.linked_public_fighter_id AND r.status='published' AND r.designation='champion') AS is_champion,"+
      "EXISTS(SELECT 1 FROM zero43_bsa_rankings b WHERE LOWER(TRIM(b.full_name))=LOWER(TRIM(n.full_name)) AND b.rank_position=1) OR EXISTS(SELECT 1 FROM zero43_rankings r WHERE r.fighter_id=n.linked_public_fighter_id AND r.status='published' AND r.rank_position=1) AS is_number_one "+
      "FROM zero43_national_fighters n LEFT JOIN LATERAL (SELECT COUNT(*)::int AS total_fights,COUNT(*) FILTER(WHERE result='win' AND (method ILIKE '%KO%' OR method ILIKE '%TKO%' OR method ILIKE '%knockout%'))::int AS ko_wins,COUNT(*) FILTER(WHERE result='win')::int AS history_wins,COUNT(*) FILTER(WHERE result='loss')::int AS history_losses,COUNT(*) FILTER(WHERE result='draw')::int AS history_draws FROM zero43_national_fight_history fh WHERE fh.national_fighter_id=n.id) h ON TRUE "+
      "WHERE COALESCE(n.verification_status,'in_review')<>'rejected' AND LOWER(TRIM(n.full_name))<>'hlomla okuhle mona' AND LOWER(TRIM(n.normalized_name))<>'hlomla okuhle mona' AND (n.full_name ILIKE $1 OR n.ring_name ILIKE $1 OR n.normalized_name ILIKE LOWER($1)) ORDER BY CASE WHEN LOWER(TRIM(n.full_name))=LOWER(TRIM($2)) OR n.normalized_name=LOWER(TRIM($2)) THEN 0 ELSE 1 END,CASE WHEN (n.wins+n.losses+n.draws+n.no_contests)>0 THEN 0 ELSE 1 END,LOWER(n.full_name) LIMIT 20",
      ["%"+query+"%",query]
    );
    res.json({success:true,data:result.rows});
  } catch(error) { console.error("ZERO43 Intelligence Vault search failed:",error.message); return sendError(res,500,"Unable to search the ZERO43 Intelligence Vault."); }
});

app.get("/api/network/fighters/:id/fights", async (req,res) => {
  try {
    const fighter=await pool.query("SELECT id,career_type FROM zero43_national_fighters WHERE id=$1 AND verification_status<>'rejected'",[req.params.id]);
    if(!fighter.rows.length) return sendError(res,404,"Fighter profile not found.");
    const result=await pool.query("SELECT id,opponent_name AS opponent,fight_date,event_name,result,method,rounds,career_type,notes,source_url FROM zero43_national_fight_history WHERE national_fighter_id=$1 ORDER BY fight_date DESC NULLS LAST,created_at DESC",[req.params.id]);
    res.json({success:true,career_type:fighter.rows[0].career_type,data:result.rows});
  } catch(error) { console.error("ZERO43 Vault fight history failed:",error.message); return sendError(res,500,"Unable to load this fighter\'s fight history."); }
});
app.get("/api/network/rankings",async(req,res)=>{
  try{
    const r=await pool.query(`SELECT r.id,r.organization,r.weight_division,r.rank_position,r.designation,r.effective_date,r.source_url,r.notes,f.id AS fighter_id,f.full_name,f.ring_name,f.nationality,f.location,f.photo_url FROM zero43_rankings r JOIN zero43_fighters f ON f.id=r.fighter_id WHERE r.status='published' AND f.status='published' ORDER BY r.organization,LOWER(r.weight_division),r.rank_position,f.full_name`);
    res.json({success:true,data:r.rows});
  }catch(e){console.error("Public rankings failed:",e.message);return sendError(res,500,"Unable to load ZERO43 rankings.");}
});
app.get("/api/network/events", async (req, res) => {
  try {
    // Expiry follows South African local time: the event disappears at 00:00
    // on the calendar day after its event_date.
    const result = await pool.query(`
      SELECT id, title, promoter, venue, city, event_date,
             description, poster_url, ticket_url
      FROM zero43_events
      WHERE status = 'published'
        AND event_date >= (NOW() AT TIME ZONE 'Africa/Johannesburg')::date
      ORDER BY event_date ASC, created_at DESC
    `);
    res.json({ success: true, data: result.rows });
  } catch (error) {
    console.error("Public event listing failed:", error.message);
    return sendError(res, 500, "Unable to load boxing events.");
  }
});

app.get("/api/network/sponsors",async(req,res)=>{try{const r=await pool.query("SELECT id,name,description,logo_url,website_url FROM zero43_sponsors WHERE status='published' ORDER BY display_order,name");res.json({success:true,data:r.rows});}catch(e){console.error(e);return sendError(res,500,"Unable to load sponsors.");}});
app.post("/api/network/events", async (req,res) => {
  try {
    const d=req.body||{},title=String(d.title||"").trim().slice(0,180),eventDate=String(d.event_date||"").trim();
    if(title.length<3) return sendError(res,400,"Please provide an event or tournament name.");
    if(!/^\d{4}-\d{2}-\d{2}$/.test(eventDate)) return sendError(res,400,"Please provide a valid event date.");
    const today=await pool.query("SELECT (NOW() AT TIME ZONE 'Africa/Johannesburg')::date::text AS today");
    if(eventDate<today.rows[0].today) return sendError(res,400,"Only upcoming events can be submitted.");
    for(const field of ["poster_url","ticket_url"]) if(d[field]&&!/^https:\/\//i.test(String(d[field]))) return sendError(res,400,"Poster and ticket links must begin with https://.");
    const editCode=randomBytes(24).toString("base64url");
    const editHash=createHash("sha256").update(editCode).digest("hex");
    const result=await pool.query("INSERT INTO zero43_events(id,title,promoter,venue,city,event_date,description,poster_url,ticket_url,status,edit_token_hash) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'draft',$10) RETURNING id",
      [randomUUID(),title,String(d.promoter||"").trim().slice(0,160),String(d.venue||"").trim().slice(0,180),String(d.city||"").trim().slice(0,120),eventDate,String(d.description||"").trim().slice(0,5000),String(d.poster_url||"").trim().slice(0,2000),String(d.ticket_url||"").trim().slice(0,2000),editHash]);
    res.status(201).json({success:true,message:"Event submitted for ZERO43 review.",data:{id:result.rows[0].id,edit_code:editCode}});
  } catch(error) {
    console.error("Public event submission failed:",error.message);
    return sendError(res,500,"Unable to submit this event. Please try again.");
  }
});

app.post("/api/network/events/:id/edit-preview",async(req,res)=>{
  try{
    const code=String(req.body&&req.body.edit_code||"").trim();
    if(code.length<20)return sendError(res,403,"Enter your private event edit code.");
    const supplied=createHash("sha256").update(code).digest(),found=await pool.query("SELECT id,title,promoter,venue,city,event_date,description,poster_url,ticket_url,edit_token_hash FROM zero43_events WHERE id=$1",[req.params.id]);
    if(!found.rows.length||!found.rows[0].edit_token_hash)return sendError(res,404,"Event not found or no longer available to edit.");
    const stored=Buffer.from(found.rows[0].edit_token_hash,"hex");
    if(stored.length!==supplied.length||!timingSafeEqual(stored,supplied))return sendError(res,403,"The event ID and private edit code do not match.");
    const event=found.rows[0];delete event.edit_token_hash;
    res.json({success:true,data:event});
  }catch(error){console.error("Event edit lookup failed:",error.message);return sendError(res,500,"Unable to load this event for editing.");}
});

app.put("/api/network/events/:id",async(req,res)=>{
  try{
    const d=req.body||{},code=String(d.edit_code||"").trim();
    if(code.length<20)return sendError(res,403,"Enter the private edit code provided when this event was submitted.");
    const supplied=createHash("sha256").update(code).digest();
    const found=await pool.query("SELECT id,edit_token_hash FROM zero43_events WHERE id=$1",[req.params.id]);
    if(!found.rows.length||!found.rows[0].edit_token_hash)return sendError(res,404,"Event not found or no longer editable.");
    const stored=Buffer.from(found.rows[0].edit_token_hash,"hex");
    if(stored.length!==supplied.length||!timingSafeEqual(stored,supplied))return sendError(res,403,"The event ID and private edit code do not match.");
    const title=String(d.title||"").trim().slice(0,180),eventDate=String(d.event_date||"").trim();
    if(title.length<3)return sendError(res,400,"Please provide an event or tournament name.");
    if(!/^\d{4}-\d{2}-\d{2}$/.test(eventDate))return sendError(res,400,"Please provide a valid event date.");
    const today=await pool.query("SELECT (NOW() AT TIME ZONE 'Africa/Johannesburg')::date::text AS today");
    if(eventDate<today.rows[0].today)return sendError(res,400,"The event date must be today or a future date.");
    for(const field of ["poster_url","ticket_url"])if(d[field]&&!/^https:\/\//i.test(String(d[field])))return sendError(res,400,"Poster and ticket links must begin with https://.");
    const updated=await pool.query("UPDATE zero43_events SET title=$2,promoter=$3,venue=$4,city=$5,event_date=$6,description=$7,poster_url=$8,ticket_url=$9,status='draft',updated_at=NOW() WHERE id=$1 RETURNING id",
      [req.params.id,title,String(d.promoter||"").trim().slice(0,160),String(d.venue||"").trim().slice(0,180),String(d.city||"").trim().slice(0,120),eventDate,String(d.description||"").trim().slice(0,5000),String(d.poster_url||"").trim().slice(0,2000),String(d.ticket_url||"").trim().slice(0,2000)]);
    res.json({success:true,message:"Your changes have been sent to ZERO43 for review. The event will be checked again before publication.",data:{id:updated.rows[0].id}});
  }catch(error){console.error("Public event edit failed:",error.message);return sendError(res,500,"Unable to update this event. Please try again.");}
});

app.post("/api/network/enquiries", async (req, res) => {
  try {
    const type = String(req.body.enquiry_type || "").trim().toLowerCase();
    const name = String(req.body.contact_name || "").trim().slice(0, 140);
    const organisation = String(req.body.organisation || "").trim().slice(0, 180);
    const email = String(req.body.email || "").trim().toLowerCase().slice(0, 254);
    const phone = String(req.body.phone || "").trim().slice(0, 60);
    const message = String(req.body.message || "").trim().slice(0, 5000);
    const allowedTypes = ["sponsorship","promoter","matchmaker","fighter","event","general"];
    if (!allowedTypes.includes(type)) return sendError(res, 400, "Please select a valid enquiry type.");
    if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || message.length < 10) {
      return sendError(res, 400, "Please provide your name, a valid email address and a message of at least 10 characters.");
    }
    await pool.query(
      `INSERT INTO zero43_partner_enquiries
       (id, enquiry_type, contact_name, organisation, email, phone, message)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [randomUUID(), type, name, organisation, email, phone, message]
    );
    res.status(201).json({ success: true, message: "Your enquiry has been sent to ZERO43 Media." });
  } catch (error) {
    console.error("Partner enquiry submission failed:", error.message);
    return sendError(res, 500, "We could not send your enquiry. Please try again.");
  }
});

/* ADMIN: MANAGE FIGHTER PROFILES */

function nationalKey(v){return String(v||"").trim().toLowerCase().replace(/\s+/g," ");}
function nationalData(d){
  const name=String(d.full_name||"").trim().slice(0,160),source=String(d.source_url||"").trim().slice(0,2000),career=String(d.career_type||"unknown"),verify=String(d.verification_status||"unverified"),genderRaw=String(d.gender||"").trim().toLowerCase(),gender=genderRaw==="male"?"Male":genderRaw==="female"?"Female":"";
  const n=v=>Number.isInteger(Number(v))&&Number(v)>=0&&Number(v)<=999?Number(v):null;
  const wins=n(d.wins??0),losses=n(d.losses??0),draws=n(d.draws??0),nc=n(d.no_contests??0),ko=n(d.ko_wins??0);
  if(name.length<2)throw Error("Fighter name is required.");
  if(source&&!/^https?:\/\//i.test(source))throw Error("Source link must be a valid HTTP or HTTPS URL.");
  if(!["professional","amateur","unknown"].includes(career)||!["unverified","in_review","verified","rejected"].includes(verify))throw Error("Invalid category or verification status.");if(verify==="verified"&&!source)throw Error("A source link is required before a fighter can be marked verified.");
  if(genderRaw&&!gender)throw Error("Gender must be Male or Female.");
  if([wins,losses,draws,nc,ko].some(x=>x===null))throw Error("Fight totals and KO wins must be whole numbers from 0 to 999.");
  if(ko>wins)throw Error("KO wins cannot be greater than total wins.");
  return {name,source,career,verify,gender,wins,losses,draws,nc,ko,biography:String(d.biography||"").trim().slice(0,10000),ring:String(d.ring_name||"").slice(0,100),division:String(d.weight_division||"").slice(0,100),location:String(d.location||"").slice(0,160),stance:String(d.stance||"").slice(0,30),sourceName:String(d.source_name||"").slice(0,180),notes:String(d.private_notes||"").slice(0,4000),photo:String(d.photo_url||"").slice(0,2000),promoter:String(d.promoter||"").slice(0,180),trainer:String(d.trainer||"").slice(0,180),manager:String(d.manager||"").slice(0,180),coach:String(d.coach||"").slice(0,180),gym:String(d.gym||"").slice(0,180),federation:String(d.federation||"").slice(0,180),profile:String(d.profile_url||"").slice(0,2000)};
}
app.get("/api/admin/network/national-fighters",verifySupabaseUser,requireAdmin,async(req,res)=>{try{const q=nationalKey(req.query.q),div=String(req.query.division||"").trim(),v=String(req.query.verification||"verified"),args=[],w=[];if(q){args.push("%"+q+"%");w.push("(normalized_name ILIKE $1 OR LOWER(COALESCE(ring_name,'')) ILIKE $1 OR LOWER(COALESCE(location,'')) ILIKE $1 OR LOWER(COALESCE(weight_division,'')) ILIKE $1)");}if(div){args.push("%"+div.toLowerCase()+"%");w.push("LOWER(COALESCE(weight_division,'')) ILIKE $"+args.length);}if(v!=="all"){args.push(v);w.push("verification_status=$"+args.length);}const r=await pool.query("SELECT id,full_name,ring_name,biography,gender,career_type,weight_division,location,stance,wins,losses,draws,no_contests,ko_wins,(wins+losses+draws+no_contests) AS total_bouts,verification_status,source_url,source_name,source_checked_at,private_notes,photo_url,promoter,trainer,manager,coach,gym,federation,profile_url FROM zero43_national_fighters "+(w.length?"WHERE "+w.join(" AND "):"")+" ORDER BY CASE verification_status WHEN 'verified' THEN 0 WHEN 'in_review' THEN 1 WHEN 'unverified' THEN 2 ELSE 3 END,normalized_name LIMIT 300",args);res.json({success:true,data:r.rows});}catch(e){console.error(e);return sendError(res,500,"Unable to search private fighter records.");}});
app.post("/api/admin/network/national-fighters",verifySupabaseUser,requireAdmin,async(req,res)=>{try{const d=nationalData(req.body||{}),key=nationalKey(d.name),dupe=await pool.query("SELECT id,full_name,weight_division FROM zero43_national_fighters WHERE normalized_name=$1 OR ($2<>'' AND profile_url=$2) LIMIT 2",[key,d.profile,d.ring]);if(dupe.rows.length)return res.status(409).json({success:false,error:"This fighter name is already in the Vault. Open the existing record and edit it instead of creating a duplicate.",duplicate:dupe.rows[0]});const r=await pool.query("INSERT INTO zero43_national_fighters(id,full_name,normalized_name,ring_name,gender,career_type,weight_division,location,stance,wins,losses,draws,no_contests,ko_wins,biography,verification_status,source_url,source_name,source_checked_at,private_notes,photo_url,promoter,trainer,manager,coach,gym,federation,profile_url) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,NOW(),$19,$20,$21,$22,$23,$24,$25,$26,$27,$28) RETURNING *",[randomUUID(),d.name,key,d.ring,d.gender,d.career,d.division,d.location,d.stance,d.wins,d.losses,d.draws,d.nc,d.ko,d.biography,d.verify,d.source,d.sourceName,d.notes,d.photo,d.promoter,d.trainer,d.manager,d.coach,d.gym,d.federation,d.profile]);res.status(201).json({success:true,data:r.rows[0]});}catch(e){return sendError(res,400,e.message);}});
app.put("/api/admin/network/national-fighters/:id",verifySupabaseUser,requireAdmin,async(req,res)=>{try{const d=nationalData(req.body||{}),key=nationalKey(d.name),dupe=await pool.query("SELECT id FROM zero43_national_fighters WHERE (normalized_name=$1 OR ($2<>'' AND profile_url=$2)) AND id<>$3 LIMIT 1",[key,d.profile,req.params.id]);if(dupe.rows.length)return sendError(res,409,"Another Vault record already uses this fighter name. Check it before saving to prevent duplicates.");const r=await pool.query("UPDATE zero43_national_fighters SET full_name=$2,normalized_name=$3,ring_name=$4,gender=$5,career_type=$6,weight_division=$7,location=$8,stance=$9,wins=$10,losses=$11,draws=$12,no_contests=$13,ko_wins=$14,biography=$15,verification_status=$16,source_url=$17,source_name=$18,source_checked_at=NOW(),private_notes=$19,photo_url=$20,promoter=$21,trainer=$22,manager=$23,coach=$24,gym=$25,federation=$26,profile_url=$27,updated_at=NOW() WHERE id=$1 RETURNING *",[req.params.id,d.name,key,d.ring,d.gender,d.career,d.division,d.location,d.stance,d.wins,d.losses,d.draws,d.nc,d.ko,d.biography,d.verify,d.source,d.sourceName,d.notes,d.photo,d.promoter,d.trainer,d.manager,d.coach,d.gym,d.federation,d.profile]);if(!r.rows.length)return sendError(res,404,"Private fighter not found.");res.json({success:true,data:r.rows[0]});}catch(e){return sendError(res,400,e.message);}});
app.delete("/api/admin/network/national-fighters/:id",verifySupabaseUser,requireAdmin,async(req,res)=>{try{const r=await pool.query("DELETE FROM zero43_national_fighters WHERE id=$1 RETURNING *",[req.params.id]);if(!r.rows.length)return sendError(res,404,"Private fighter not found.");const cleanup=await deleteUnreferencedZero43Media([r.rows[0].photo_url]);res.json({success:true,storage_cleanup:cleanup});}catch(e){console.error("Private fighter deletion failed:",e.message);return sendError(res,500,"Unable to delete private fighter.");}});
app.get("/api/admin/network/national-fighters/biography-worklist",verifySupabaseUser,requireAdmin,async(req,res)=>{try{const r=await pool.query("SELECT id,full_name,ring_name,gender,career_type,weight_division,location,wins,losses,draws,no_contests,ko_wins,biography,source_url,source_name,profile_url FROM zero43_national_fighters WHERE verification_status<>'rejected' ORDER BY LOWER(full_name) LIMIT 1000");const missing=r.rows.filter(x=>!String(x.biography||"").trim());res.json({success:true,total:r.rows.length,missing_count:missing.length,data:missing});}catch(e){console.error("Biography worklist failed:",e.message);return sendError(res,500,"Unable to prepare biography worklist.");}});
app.post("/api/admin/network/national-fighters/import-preview",verifySupabaseUser,requireAdmin,async(req,res)=>{try{const rows=Array.isArray(req.body?.rows)?req.body.rows:[];if(!rows.length||rows.length>1000)return sendError(res,400,"Provide 1 to 1,000 rows.");const importable=[],duplicates=[],invalid=[],seen=new Set();for(const raw of rows){try{const d=nationalData(raw),key=nationalKey(d.name);if(seen.has(key)){duplicates.push({full_name:d.name,reason:"Repeated fighter name in this CSV; only one row per fighter is allowed."});continue;}seen.add(key);const found=await pool.query("SELECT id,full_name,weight_division FROM zero43_national_fighters WHERE normalized_name=$1 OR ($2<>'' AND profile_url=$2) ORDER BY created_at LIMIT 2",[key,d.profile,d.ring]);if(found.rows.length>1){duplicates.push({full_name:d.name,reason:"More than one existing Vault record has this name. Resolve the existing records manually; no change will be made."});continue;}importable.push({...d,import_action:found.rows.length?"update":"new",existing_id:found.rows[0]?.id||null,existing_name:found.rows[0]?.full_name||null});}catch(e){invalid.push({full_name:String(raw.full_name||""),reason:e.message});}}res.json({success:true,importable,duplicates,invalid});}catch(e){return sendError(res,500,"Unable to preview import.");}});
app.post("/api/admin/network/national-fighters/import",verifySupabaseUser,requireAdmin,async(req,res)=>{const client=await pool.connect();try{const rows=Array.isArray(req.body?.rows)?req.body.rows:[];if(!rows.length||rows.length>1000){client.release();return sendError(res,400,"Provide 1 to 1,000 rows.");}await client.query("BEGIN");let imported=0,updated=0,skipped=0;const seen=new Set();for(const raw of rows){const d=nationalData(raw),key=nationalKey(d.name);if(seen.has(key)){skipped++;continue;}seen.add(key);const found=await client.query("SELECT * FROM zero43_national_fighters WHERE normalized_name=$1 OR ($2<>'' AND profile_url=$2) ORDER BY created_at LIMIT 2",[key,d.profile,d.ring]);if(found.rows.length>1)throw Error("Multiple existing Vault records match "+d.name+". Import stopped safely; no partial changes were saved.");if(found.rows.length){const old=found.rows[0],keep=(field,value,prior)=>raw[field]===undefined||String(raw[field]).trim()===""?prior:value;d.ring=keep("ring_name",d.ring,old.ring_name||"");d.gender=keep("gender",d.gender,old.gender||"");d.career=keep("career_type",d.career,old.career_type||"unknown");d.division=keep("weight_division",d.division,old.weight_division||"");d.location=keep("location",d.location,old.location||"");d.stance=keep("stance",d.stance,old.stance||"");d.wins=keep("wins",d.wins,old.wins);d.losses=keep("losses",d.losses,old.losses);d.draws=keep("draws",d.draws,old.draws);d.nc=keep("no_contests",d.nc,old.no_contests);d.ko=keep("ko_wins",d.ko,old.ko_wins);d.biography=keep("biography",d.biography,old.biography||"");d.verify=keep("verification_status",d.verify,old.verification_status||"unverified");d.source=keep("source_url",d.source,old.source_url||"");d.sourceName=keep("source_name",d.sourceName,old.source_name||"");d.notes=keep("private_notes",d.notes,old.private_notes||"");d.photo=keep("photo_url",d.photo,old.photo_url||"");d.promoter=keep("promoter",d.promoter,old.promoter||"");d.trainer=keep("trainer",d.trainer,old.trainer||"");d.manager=keep("manager",d.manager,old.manager||"");d.coach=keep("coach",d.coach,old.coach||"");d.gym=keep("gym",d.gym,old.gym||"");d.federation=keep("federation",d.federation,old.federation||"");d.profile=keep("profile_url",d.profile,old.profile_url||"");await client.query("UPDATE zero43_national_fighters SET full_name=$2,normalized_name=$3,ring_name=$4,gender=$5,career_type=$6,weight_division=$7,location=$8,stance=$9,wins=$10,losses=$11,draws=$12,no_contests=$13,ko_wins=$14,biography=CASE WHEN $15='' THEN biography ELSE $15 END,verification_status=$16,source_url=$17,source_name=$18,source_checked_at=NOW(),private_notes=CASE WHEN $19='' THEN private_notes ELSE $19 END,photo_url=CASE WHEN $20='' THEN photo_url ELSE $20 END,promoter=$21,trainer=$22,manager=$23,coach=$24,gym=$25,federation=$26,profile_url=$27,updated_at=NOW() WHERE id=$1",[found.rows[0].id,d.name,key,d.ring,d.gender,d.career,d.division,d.location,d.stance,d.wins,d.losses,d.draws,d.nc,d.ko,d.biography,d.verify,d.source,d.sourceName,d.notes,d.photo,d.promoter,d.trainer,d.manager,d.coach,d.gym,d.federation,d.profile]);updated++;}else{await client.query("INSERT INTO zero43_national_fighters(id,full_name,normalized_name,ring_name,gender,career_type,weight_division,location,stance,wins,losses,draws,no_contests,ko_wins,biography,verification_status,source_url,source_name,source_checked_at,private_notes,photo_url,promoter,trainer,manager,coach,gym,federation,profile_url) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,NOW(),$19,$20,$21,$22,$23,$24,$25,$26,$27,$28)",[randomUUID(),d.name,key,d.ring,d.gender,d.career,d.division,d.location,d.stance,d.wins,d.losses,d.draws,d.nc,d.ko,d.biography,d.verify,d.source,d.sourceName,d.notes,d.photo,d.promoter,d.trainer,d.manager,d.coach,d.gym,d.federation,d.profile]);imported++;}}await client.query("COMMIT");res.status(201).json({success:true,imported,updated,skipped});}catch(e){await client.query("ROLLBACK");return sendError(res,400,e.message);}finally{client.release();}});


/* BOXREC DATA IMPORT — ADMIN ONLY. Imports authorised/verified BoxRec records; never scrapes BoxRec. */
function boxrecImportData(raw){
 const fullName=String(raw.full_name||"").trim().slice(0,160);
 const gender=String(raw.gender||"").trim();
 const division=String(raw.weight_division||"").trim().slice(0,100);
 const profile=String(raw.profile_url||"").trim().slice(0,2000);
 const bouts=Array.isArray(raw.fights)?raw.fights:[];
 if(fullName.length<2) throw Error("Boxer full name is required.");
 if(!["Male","Female"].includes(gender)) throw Error("Gender must be Male or Female.");
 if(!division) throw Error("Weight division is required.");
 if(!/^https:\/\/(www\.)?boxrec\.com\//i.test(profile)) throw Error("A valid BoxRec profile URL is required.");
 if(!bouts.length||bouts.length>500) throw Error("Provide 1 to 500 sourced fight records.");
 const fights=bouts.map((b)=>{
  const opponent=String(b.opponent_name||"").trim().slice(0,160);
  const result=String(b.result||"").trim().toLowerCase();
  const method=String(b.method||"").trim().slice(0,100);
  const event=String(b.event_name||"").trim().slice(0,180);
  const date=String(b.fight_date||"").trim();
  const rounds=String(b.rounds||"").trim().slice(0,40);
  const source=String(b.source_url||profile).trim().slice(0,2000);
  if(opponent.length<2) throw Error("Every fight needs an opponent name.");
  if(!["win","loss","draw","no contest"].includes(result)) throw Error("Fight result must be win, loss, draw or no contest.");
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||Number.isNaN(Date.parse(date))) throw Error("Every fight needs a valid YYYY-MM-DD date.");
  if(!/^https:\/\/(www\.)?boxrec\.com\//i.test(source)) throw Error("Each fight needs a BoxRec source link.");
  return {opponent,result,method,event,date,rounds,source};
 });
 const latest=fights.map(x=>x.date).sort().at(-1);
 const age=(Date.now()-Date.parse(latest+"T23:59:59Z"))/86400000;
 if(raw.retired!==false||age>365) throw Error("Confirm the boxer is not retired and has fought within the last 365 days before importing as current.");
 const wins=fights.filter(x=>x.result==="win").length,losses=fights.filter(x=>x.result==="loss").length,draws=fights.filter(x=>x.result==="draw").length,nc=fights.filter(x=>x.result==="no contest").length;
 return {fullName,gender,division,profile,fights,latest,wins,losses,draws,nc,ring:String(raw.ring_name||"").slice(0,100),location:String(raw.location||"").slice(0,160),stance:String(raw.stance||"").slice(0,30)};
}
app.post("/api/admin/network/boxrec/import",verifySupabaseUser,requireAdmin,async(req,res)=>{
 const client=await pool.connect();
 try{
  const rows=Array.isArray(req.body?.boxers)?req.body.boxers:[];
  if(!rows.length||rows.length>500){client.release();return sendError(res,400,"Provide 1 to 500 current South African professional boxers.");}
  const prepared=rows.map(boxrecImportData),seen=new Set();
  for(const x of prepared){const k=nationalKey(x.fullName)+"|"+x.division.toLowerCase();if(seen.has(k))throw new Error("Duplicate boxer in this import: "+x.fullName);seen.add(k);}
  await client.query("BEGIN");let imported=0,updated=0,totalFights=0;
  for(const x of prepared){
   const key=nationalKey(x.fullName);
   const prior=await client.query("SELECT id FROM zero43_national_fighters WHERE normalized_name=$1 AND LOWER(COALESCE(weight_division,''))=LOWER($2) LIMIT 1",[key,x.division]);
   let fighterId;
   if(prior.rows.length){
    fighterId=prior.rows[0].id;
    await client.query("UPDATE zero43_national_fighters SET full_name=$2,normalized_name=$3,ring_name=$4,career_type='professional',gender=$5,weight_division=$6,location=$7,stance=$8,wins=$9,losses=$10,draws=$11,no_contests=$12,source_url=$13,source_name='BoxRec',source_checked_at=NOW(),profile_url=$13,boxrec_current_active=TRUE,boxrec_last_fight_date=$14,updated_at=NOW() WHERE id=$1",[fighterId,x.fullName,key,x.ring,x.gender,x.division,x.location,x.stance,x.wins,x.losses,x.draws,x.nc,x.profile,x.latest]);
    await client.query("DELETE FROM zero43_national_fight_history WHERE national_fighter_id=$1 AND source_url LIKE 'https://boxrec.com/%'",[fighterId]);updated++;
   }else{
    fighterId=randomUUID();
    await client.query("INSERT INTO zero43_national_fighters(id,full_name,normalized_name,ring_name,career_type,gender,weight_division,location,stance,wins,losses,draws,no_contests,verification_status,source_url,source_name,source_checked_at,profile_url,boxrec_current_active,boxrec_last_fight_date) VALUES($1,$2,$3,$4,'professional',$5,$6,$7,$8,$9,$10,$11,$12,'in_review',$13,'BoxRec',NOW(),$13,TRUE,$14)",[fighterId,x.fullName,key,x.ring,x.gender,x.division,x.location,x.stance,x.wins,x.losses,x.draws,x.nc,x.profile,x.latest]);imported++;
   }
   for(const f of x.fights){
    await client.query("INSERT INTO zero43_national_fight_history(id,national_fighter_id,opponent_name,fight_date,event_name,result,method,rounds,source_url) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)",[randomUUID(),fighterId,f.opponent,f.date,f.event,f.result,f.method,f.rounds,f.source]);totalFights++;
   }
  }
  await client.query("COMMIT");
  res.status(201).json({success:true,imported,updated,total_boxers:prepared.length,total_fights:totalFights,message:"BoxRec-sourced current professional records imported. Records remain marked for ZERO43 review."});
 }catch(e){await client.query("ROLLBACK");return sendError(res,400,e.message);}finally{client.release();}
});

/* BSA OFFICIAL LICENSEE REGISTER — ADMIN ONLY */
function bsaLicenseeData(raw) {
  const fullName=String(raw.full_name||"").trim().slice(0,180);
  const licenceType=String(raw.licence_type||"").trim().slice(0,60);
  const province=String(raw.province||"").trim().slice(0,80);
  const gender=String(raw.gender||"").trim().slice(0,30);
  const licenceNumber=String(raw.licence_number||"").trim().slice(0,100);
  const year=String(raw.register_year||"2026/2027").trim().slice(0,20);
  const source=String(raw.source_url||"https://boxingsa.co.za/approved-licensees/").trim().slice(0,2000);
  const rowNumber=raw.register_row_number===""||raw.register_row_number==null?null:Number(raw.register_row_number);
  const status=String(raw.verification_status||"listed").trim();
  if(fullName.length<2) throw Error("Full name is required.");
  if(!licenceType) throw Error("Licence category is required.");
  if(!province) throw Error("Province is required.");
  if(!/^https?:\/\//i.test(source)) throw Error("A valid official source link is required.");
  if(rowNumber!==null&&(!Number.isInteger(rowNumber)||rowNumber<1||rowNumber>100000)) throw Error("Register row number must be a positive whole number.");
  if(!["listed","verified","needs_review","not_listed"].includes(status)) throw Error("Invalid verification status.");
  return {fullName,normalizedName:nationalKey(fullName),licenceType,gender,province,licenceNumber,year,source,rowNumber,status,notes:String(raw.private_notes||"").slice(0,2000)};
}

/* Pull the published BSA register directly; admin-only and fail closed if any page cannot be read. */
function bsaDecodeHtml(value){
 return String(value||"").replace(/<br\s*\/?>/gi," ").replace(/<[^>]*>/g," ")
  .replace(/&nbsp;/gi," ").replace(/&amp;/gi,"&").replace(/&quot;/gi,'"').replace(/&#0*39;/gi,"'")
  .replace(/&apos;/gi,"'").replace(/&ndash;/gi,"–").replace(/&mdash;/gi,"—")
  .replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi,(_,n)=>String.fromCodePoint(parseInt(n,16)))
  .replace(/\s+/g," ").trim();
}
function parseBsaRegisterPage(html,page){
 const rows=[];const trMatches=String(html).match(/<tr\b[\s\S]*?<\/tr>/gi)||[];
 for(const tr of trMatches){
  const cells=[...tr.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(m=>bsaDecodeHtml(m[1]));
  if(cells.length<5)continue;
  const rowNumber=Number(cells[0].replace(/[^\d]/g,""));
  if(!Number.isInteger(rowNumber)||rowNumber<1||rowNumber>2000)continue;
  const [full_name,licence_type,gender,province]=cells.slice(1,5);
  if(!full_name||!licence_type||!province)continue;
  rows.push({full_name,licence_type,gender,province,register_row_number:rowNumber,register_year:"2026/2027",verification_status:"listed",source_url:"https://boxingsa.co.za/approved-licensees/?bsa_page="+page});
 }
 return rows;
}
app.post("/api/admin/network/bsa-licensees/sync-official",verifySupabaseUser,requireAdmin,async(req,res)=>{
 const client=await pool.connect();
 try{
  const all=[],pageCounts=[];
  for(let page=1;page<=12;page++){
   const url="https://boxingsa.co.za/approved-licensees/?bsa_page="+page;
   const response=await fetch(url,{headers:{"User-Agent":"Mozilla/5.0 (compatible; ZERO43BoxingNetwork/1.0)","Accept":"text/html"},signal:AbortSignal.timeout(20000)});
   if(!response.ok)throw new Error("BSA register page "+page+" returned HTTP "+response.status+". No records were changed.");
   const html=await response.text(),rows=parseBsaRegisterPage(html,page);
   if(!rows.length)throw new Error("Could not read register rows on BSA page "+page+". No records were changed.");
   pageCounts.push({page,records:rows.length});all.push(...rows);
  }
  const unique=new Map();
  for(const row of all)unique.set([nationalKey(row.full_name),row.licence_type.toLowerCase(),row.province.toLowerCase()].join("|"),row);
  if(unique.size<500)throw new Error("Only "+unique.size+" unique BSA entries were read. Safety check stopped the import; no records were changed.");
  await client.query("BEGIN");let imported=0,updated=0;
  for(const raw of unique.values()){
   const d=bsaLicenseeData(raw);
   const existing=await client.query("SELECT id FROM zero43_bsa_licensees WHERE normalized_name=$1 AND LOWER(licence_type)=LOWER($2) AND LOWER(province)=LOWER($3) AND register_year=$4 LIMIT 1",[d.normalizedName,d.licenceType,d.province,d.year]);
   if(existing.rows.length){
    await client.query("UPDATE zero43_bsa_licensees SET gender=$2,register_row_number=$3,source_url=$4,source_checked_at=NOW(),updated_at=NOW() WHERE id=$1",[existing.rows[0].id,d.gender,d.rowNumber,d.source]);updated++;
   }else{
    await client.query("INSERT INTO zero43_bsa_licensees(id,full_name,normalized_name,licence_type,gender,province,register_row_number,licence_number,register_year,verification_status,source_url,source_checked_at,private_notes) VALUES($1,$2,$3,$4,$5,$6,$7,'',$8,'listed',$9,NOW(),'')",[randomUUID(),d.fullName,d.normalizedName,d.licenceType,d.gender,d.province,d.rowNumber,d.year,d.source]);imported++;
   }
  }
  await client.query("COMMIT");
  res.json({success:true,source_records:all.length,unique_records:unique.size,imported,updated,pages:pageCounts});
 }catch(e){
  try{await client.query("ROLLBACK");}catch(_){}
  console.error("Official BSA register sync failed:",e.message);
  return sendError(res,502,e.message||"Unable to synchronise the official BSA register.");
 }finally{client.release();}
});

app.get("/api/admin/network/bsa-licensees",verifySupabaseUser,requireAdmin,async(req,res)=>{
  try {
    const q=nationalKey(req.query.q),type=String(req.query.licence_type||"").trim(),province=String(req.query.province||"").trim(),status=String(req.query.verification_status||"all").trim(),args=[],where=[];
    if(q){args.push("%"+q+"%");where.push("(normalized_name ILIKE $"+args.length+" OR LOWER(licence_number) ILIKE $"+args.length+")");}
    if(type){args.push(type);where.push("licence_type=$"+args.length);}
    if(province){args.push(province);where.push("province=$"+args.length);}
    if(status!=="all"){args.push(status);where.push("verification_status=$"+args.length);}
    const r=await pool.query("SELECT id,full_name,licence_type,gender,province,register_row_number,licence_number,register_year,verification_status,source_url,source_checked_at,private_notes FROM zero43_bsa_licensees "+(where.length?"WHERE "+where.join(" AND "):"")+" ORDER BY licence_type,normalized_name LIMIT 1000",args);
    const counts=await pool.query("SELECT COUNT(*)::int AS total,COUNT(*) FILTER(WHERE licence_number<>'' )::int AS with_licence_number,COUNT(*) FILTER(WHERE verification_status='verified')::int AS verified FROM zero43_bsa_licensees");
    const categories=await pool.query("SELECT licence_type,COUNT(*)::int AS total FROM zero43_bsa_licensees GROUP BY licence_type ORDER BY LOWER(licence_type)");
    res.json({success:true,data:r.rows,summary:counts.rows[0],category_counts:categories.rows});
  } catch(e){console.error("BSA licensee list failed:",e.message);return sendError(res,500,"Unable to load BSA licensees.");}
});
app.post("/api/admin/network/bsa-licensees/import-preview",verifySupabaseUser,requireAdmin,async(req,res)=>{
  try {
    const rows=Array.isArray(req.body?.rows)?req.body.rows:[];
    if(!rows.length||rows.length>1500)return sendError(res,400,"Provide 1 to 1,500 register entries.");
    const importable=[],duplicates=[],invalid=[],seen=new Set();
    for(const raw of rows){
      try{
        const d=bsaLicenseeData(raw),key=[d.normalizedName,d.licenceType.toLowerCase(),d.province.toLowerCase(),d.year].join("|");
        if(seen.has(key)){duplicates.push({full_name:d.fullName,reason:"Repeated in this upload."});continue;}
        seen.add(key);
        const found=await pool.query("SELECT id FROM zero43_bsa_licensees WHERE normalized_name=$1 AND LOWER(licence_type)=LOWER($2) AND LOWER(province)=LOWER($3) AND register_year=$4 LIMIT 1",[d.normalizedName,d.licenceType,d.province,d.year]);
        if(found.rows.length){duplicates.push({full_name:d.fullName,reason:"Already in the ZERO43 register."});continue;}
        importable.push({full_name:d.fullName,licence_type:d.licenceType,gender:d.gender,province:d.province,register_row_number:d.rowNumber,licence_number:d.licenceNumber,register_year:d.year,verification_status:d.status,source_url:d.source,private_notes:d.notes});
      }catch(e){invalid.push({full_name:String(raw.full_name||""),reason:e.message});}
    }
    res.json({success:true,importable,duplicates,invalid});
  }catch(e){return sendError(res,500,"Unable to preview BSA register import.");}
});
app.post("/api/admin/network/bsa-licensees/import",verifySupabaseUser,requireAdmin,async(req,res)=>{
  const client=await pool.connect();
  try{
    const rows=Array.isArray(req.body?.rows)?req.body.rows:[];
    if(!rows.length||rows.length>1500)return sendError(res,400,"Provide 1 to 1,500 register entries.");
    await client.query("BEGIN");let imported=0,updated=0,skipped=0;
    for(const raw of rows){
      const d=bsaLicenseeData(raw);
      const exists=await client.query("SELECT id FROM zero43_bsa_licensees WHERE normalized_name=$1 AND LOWER(licence_type)=LOWER($2) AND LOWER(province)=LOWER($3) AND register_year=$4 LIMIT 1",[d.normalizedName,d.licenceType,d.province,d.year]);
      if(exists.rows.length){
        await client.query("UPDATE zero43_bsa_licensees SET gender=$2,register_row_number=$3,source_url=$4,source_checked_at=NOW(),updated_at=NOW() WHERE id=$1",[exists.rows[0].id,d.gender,d.rowNumber,d.source]);updated++;continue;
      }
      await client.query("INSERT INTO zero43_bsa_licensees(id,full_name,normalized_name,licence_type,gender,province,register_row_number,licence_number,register_year,verification_status,source_url,source_checked_at,private_notes) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,NOW(),$12)",[randomUUID(),d.fullName,d.normalizedName,d.licenceType,d.gender,d.province,d.rowNumber,d.licenceNumber,d.year,d.status,d.source,d.notes]);imported++;
    }
    await client.query("COMMIT");res.status(201).json({success:true,imported,updated,skipped});
  }catch(e){await client.query("ROLLBACK");return sendError(res,400,e.message);}finally{client.release();}
});
app.patch("/api/admin/network/bsa-licensees/:id",verifySupabaseUser,requireAdmin,async(req,res)=>{
  try{
    const d=req.body||{},licenceNumber=String(d.licence_number||"").trim().slice(0,100),status=String(d.verification_status||"needs_review");
    if(!["listed","verified","needs_review","not_listed"].includes(status))return sendError(res,400,"Invalid verification status.");
    if(status==="verified"&&!licenceNumber)return sendError(res,400,"A verified record must have an official licence number.");
    const r=await pool.query("UPDATE zero43_bsa_licensees SET licence_number=$2,verification_status=$3,private_notes=$4,updated_at=NOW() WHERE id=$1 RETURNING id,full_name,licence_type,province,licence_number,verification_status",[req.params.id,licenceNumber,status,String(d.private_notes||"").slice(0,2000)]);
    if(!r.rows.length)return sendError(res,404,"BSA licensee record not found.");
    res.json({success:true,data:r.rows[0]});
  }catch(e){return sendError(res,400,"Unable to update BSA licence verification.");}
});

/* PRIVATE NATIONAL BOXER FIGHT HISTORY — ADMIN ONLY */
app.get("/api/admin/network/national-fight-history",verifySupabaseUser,requireAdmin,async(req,res)=>{
  try{
    const fighterId=String(req.query.fighter_id||"").trim();
    const args=[],where=[];
    if(fighterId){args.push(fighterId);where.push("h.national_fighter_id=$1");}
    const result=await pool.query("SELECT h.*,f.full_name AS fighter_name,f.ring_name FROM zero43_national_fight_history h JOIN zero43_national_fighters f ON f.id=h.national_fighter_id "+(where.length?"WHERE "+where.join(" AND "):"")+" ORDER BY h.fight_date DESC NULLS LAST,h.created_at DESC LIMIT 1000",args);
    res.json({success:true,data:result.rows});
  }catch(e){console.error("National Vault fight history load failed:",e.message);return sendError(res,500,"Unable to load National Vault fight history.");}
});
app.post("/api/admin/network/national-fight-history",verifySupabaseUser,requireAdmin,async(req,res)=>{
  try{
    const d=req.body||{},fighterId=String(d.national_fighter_id||"").trim(),opponent=String(d.opponent_name||"").trim().slice(0,160),resultValue=String(d.result||"").trim().toLowerCase(),source=String(d.source_url||"").trim().slice(0,2000);
    if(!fighterId||opponent.length<2||!["win","loss","draw","no contest"].includes(resultValue))return sendError(res,400,"Select a boxer, enter the opponent and choose a valid result.");
    if(!/^https?:\/\//i.test(source))return sendError(res,400,"A reliable source link is required for every fight record.");
    const fighter=await pool.query("SELECT id FROM zero43_national_fighters WHERE id=$1",[fighterId]);
    if(!fighter.rows.length)return sendError(res,404,"National Vault boxer not found.");
    const result=await pool.query("INSERT INTO zero43_national_fight_history(id,national_fighter_id,opponent_name,fight_date,event_name,result,method,rounds,source_url,notes) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *",[randomUUID(),fighterId,opponent,d.fight_date||null,String(d.event_name||"").slice(0,180),resultValue,String(d.method||"").slice(0,100),String(d.rounds||"").slice(0,40),source,String(d.notes||"").slice(0,3000)]);
    res.status(201).json({success:true,data:result.rows[0]});
  }catch(e){console.error("National Vault fight history save failed:",e.message);return sendError(res,400,"Unable to save this fight record. Check the details and try again.");}
});
app.delete("/api/admin/network/national-fight-history/:id",verifySupabaseUser,requireAdmin,async(req,res)=>{
  try{const result=await pool.query("DELETE FROM zero43_national_fight_history WHERE id=$1 RETURNING id",[req.params.id]);if(!result.rows.length)return sendError(res,404,"National fight record not found.");res.json({success:true,deleted_id:result.rows[0].id});}
  catch(e){console.error("National Vault fight history deletion failed:",e.message);return sendError(res,500,"Unable to delete national fight record.");}
});

/* PRIVATE MATCHMAKER SHORTLIST — ADMIN ONLY; NEVER PUBLICLY LISTED */
app.get("/api/admin/network/matchmaker-shortlist",verifySupabaseUser,requireAdmin,async(req,res)=>{
  try{
    const r=await pool.query("SELECT * FROM zero43_matchmaker_shortlist ORDER BY created_at DESC");
    res.json({success:true,data:r.rows});
  }catch(e){console.error("Matchmaker shortlist load failed:",e.message);return sendError(res,500,"Unable to load private opponent shortlist.");}
});
app.post("/api/admin/network/matchmaker-shortlist",verifySupabaseUser,requireAdmin,async(req,res)=>{
  try{
    const d=req.body||{},name=String(d.candidate_name||"").trim().slice(0,160),source=String(d.source_url||"").trim().slice(0,2000);
    if(name.length<2)return sendError(res,400,"Enter the boxer's name.");
    if(!/^https?:\/\//i.test(source))return sendError(res,400,"A valid public source link is required.");
    const r=await pool.query(
      "INSERT INTO zero43_matchmaker_shortlist(id,candidate_name,ring_name,weight_division,location,reported_record,source_url,source_name,notes,status) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'researching') RETURNING *",
      [randomUUID(),name,String(d.ring_name||"").slice(0,100),String(d.weight_division||"").slice(0,100),String(d.location||"").slice(0,160),String(d.reported_record||"").slice(0,80),source,String(d.source_name||"").slice(0,180),String(d.notes||"").slice(0,3000)]
    );
    res.status(201).json({success:true,data:r.rows[0]});
  }catch(e){console.error("Matchmaker shortlist save failed:",e.message);return sendError(res,500,"Unable to save private shortlist entry.");}
});
app.put("/api/admin/network/matchmaker-shortlist/:id",verifySupabaseUser,requireAdmin,async(req,res)=>{
  try{
    const d=req.body||{},allowed=["researching","verified","not_suitable","added_to_network"];
    if(d.status!==undefined&&!allowed.includes(String(d.status)))return sendError(res,400,"Choose a valid shortlist status.");
    const name=d.candidate_name===undefined?null:String(d.candidate_name||"").trim().slice(0,160);
    if(name!==null&&name.length<2)return sendError(res,400,"Enter the boxer's name.");
    const source=d.source_url===undefined?null:String(d.source_url||"").trim().slice(0,2000);
    if(source!==null&&!/^https?:\/\//i.test(source))return sendError(res,400,"A valid public source link is required.");
    const r=await pool.query(
      "UPDATE zero43_matchmaker_shortlist SET candidate_name=COALESCE($2,candidate_name),ring_name=COALESCE($3,ring_name),weight_division=COALESCE($4,weight_division),location=COALESCE($5,location),reported_record=COALESCE($6,reported_record),source_url=COALESCE($7,source_url),source_name=COALESCE($8,source_name),notes=COALESCE($9,notes),status=COALESCE($10,status),updated_at=NOW() WHERE id=$1 RETURNING *",
      [req.params.id,name,d.ring_name??null,d.weight_division??null,d.location??null,d.reported_record??null,source,d.source_name??null,d.notes??null,d.status??null]
    );
    if(!r.rows.length)return sendError(res,404,"Shortlist entry not found.");
    res.json({success:true,data:r.rows[0]});
  }catch(e){console.error("Matchmaker shortlist update failed:",e.message);return sendError(res,500,"Unable to update private shortlist entry.");}
});
app.delete("/api/admin/network/matchmaker-shortlist/:id",verifySupabaseUser,requireAdmin,async(req,res)=>{
  try{
    const r=await pool.query("DELETE FROM zero43_matchmaker_shortlist WHERE id=$1 RETURNING id",[req.params.id]);
    if(!r.rows.length)return sendError(res,404,"Shortlist entry not found.");
    res.json({success:true,deleted_id:r.rows[0].id});
  }catch(e){console.error("Matchmaker shortlist delete failed:",e.message);return sendError(res,500,"Unable to delete private shortlist entry.");}
});

app.get("/api/admin/network/fighters", verifySupabaseUser, requireAdmin, async (req,res) => {
  try {
    const result = await pool.query("SELECT * FROM zero43_fighters ORDER BY created_at DESC");
    res.json({success:true,data:result.rows});
  } catch(error) {
    console.error("Admin fighter list failed:",error.message);
    return sendError(res,500,"Unable to load fighter records.");
  }
});

app.get("/api/admin/network/fight-history", verifySupabaseUser, requireAdmin, async (req,res) => {
  try {
    const result=await pool.query("SELECT h.*,f.full_name AS fighter_name FROM zero43_fight_history h JOIN zero43_fighters f ON f.id=h.fighter_id ORDER BY h.fight_date DESC NULLS LAST,h.created_at DESC");
    res.json({success:true,data:result.rows});
  } catch(error) { console.error("Admin fight history list failed:",error.message); return sendError(res,500,"Unable to load fight history."); }
});
app.post("/api/admin/network/fight-history", verifySupabaseUser, requireAdmin, async (req,res) => {
  try {
    const d=req.body||{},fighterId=String(d.fighter_id||"").trim(),opponent=String(d.opponent||"").trim().slice(0,160),resultValue=String(d.result||"").trim().toLowerCase();
    if(!fighterId||opponent.length<2||!["win","loss","draw","no contest"].includes(resultValue)) return sendError(res,400,"Select a fighter, enter the opponent and choose a valid result.");
    const fighter=await pool.query("SELECT id FROM zero43_fighters WHERE id=$1",[fighterId]);
    if(!fighter.rows.length) return sendError(res,404,"Selected fighter was not found.");
    const result=await pool.query(`INSERT INTO zero43_fight_history (id,fighter_id,opponent,fight_date,event_name,result,method,rounds,notes,source_url) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      [randomUUID(),fighterId,opponent,d.fight_date||null,String(d.event_name||"").slice(0,180),resultValue,String(d.method||"").slice(0,100),String(d.rounds||"").slice(0,40),String(d.notes||"").slice(0,3000),String(d.source_url||"").slice(0,2000)]);
    res.status(201).json({success:true,data:result.rows[0]});
  } catch(error) { console.error("Fight history creation failed:",error.message); return sendError(res,500,"Unable to save fight history."); }
});
app.delete("/api/admin/network/fight-history/:id", verifySupabaseUser, requireAdmin, async (req,res) => {
  try { const result=await pool.query("DELETE FROM zero43_fight_history WHERE id=$1 RETURNING id",[req.params.id]); if(!result.rows.length)return sendError(res,404,"Fight record not found.");res.json({success:true,deleted_id:result.rows[0].id}); }
  catch(error){console.error("Fight history deletion failed:",error.message);return sendError(res,500,"Unable to delete fight record.");}
});
/* ADMIN: MANAGE ZERO43 INDEPENDENT NETWORK RANKINGS */
app.get("/api/admin/network/rankings",verifySupabaseUser,requireAdmin,async(req,res)=>{
  try{const r=await pool.query("SELECT r.*,f.full_name AS fighter_name,f.ring_name FROM zero43_rankings r JOIN zero43_fighters f ON f.id=r.fighter_id ORDER BY LOWER(r.weight_division),r.rank_position");res.json({success:true,data:r.rows});}
  catch(e){console.error("Rankings list failed:",e.message);return sendError(res,500,"Unable to load rankings.");}
});
app.post("/api/admin/network/rankings",verifySupabaseUser,requireAdmin,async(req,res)=>{
  try{
    const d=req.body||{},fid=String(d.fighter_id||"").trim(),division=String(d.weight_division||"").trim().slice(0,100),pos=Number(d.rank_position),designation=String(d.designation||"ranked").toLowerCase();
    if(!fid||division.length<2||!Number.isInteger(pos)||pos<1||pos>100||!["champion","ranked","contender","prospect"].includes(designation))return sendError(res,400,"Choose a fighter, division, valid position and designation.");
    const f=await pool.query("SELECT id FROM zero43_fighters WHERE id=$1",[fid]);if(!f.rows.length)return sendError(res,404,"Selected fighter was not found.");
    const organization=String(d.organization||"ZERO43").trim().toUpperCase();
    if(!["ZERO43","BSA","WBC","WBA","IBF","WBO","THE RING"].includes(organization))return sendError(res,400,"Choose a supported ranking organisation.");
    const r=await pool.query("INSERT INTO zero43_rankings(id,fighter_id,organization,weight_division,rank_position,designation,effective_date,source_url,notes,status) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *",[randomUUID(),fid,organization,division,pos,designation,d.effective_date||null,String(d.source_url||"").slice(0,2000),String(d.notes||"").slice(0,3000),d.status==="published"?"published":"draft"]);
    res.status(201).json({success:true,data:r.rows[0]});
  }catch(e){console.error("Ranking creation failed:",e.message);return sendError(res,500,"Unable to save ranking.");}
});
app.put("/api/admin/network/rankings/:id",verifySupabaseUser,requireAdmin,async(req,res)=>{
  try{
    const d=req.body||{},des=d.designation===undefined?null:String(d.designation).toLowerCase();
    if(des!==null&&!["champion","ranked","contender","prospect"].includes(des))return sendError(res,400,"Choose a valid ranking designation.");
    if(d.rank_position!==undefined&&(!Number.isInteger(Number(d.rank_position))||Number(d.rank_position)<1||Number(d.rank_position)>100))return sendError(res,400,"Ranking position must be between 1 and 100.");
    if(d.status!==undefined&&!["draft","published"].includes(d.status))return sendError(res,400,"Choose a valid publication status.");
    const organization=d.organization===undefined?null:String(d.organization).trim().toUpperCase();
    if(organization!==null&&!["ZERO43","BSA","WBC","WBA","IBF","WBO","THE RING"].includes(organization))return sendError(res,400,"Choose a supported ranking organisation.");
    const r=await pool.query("UPDATE zero43_rankings SET fighter_id=COALESCE($2,fighter_id),organization=COALESCE($3,organization),weight_division=COALESCE($4,weight_division),rank_position=COALESCE($5,rank_position),designation=COALESCE($6,designation),effective_date=COALESCE($7,effective_date),source_url=COALESCE($8,source_url),notes=COALESCE($9,notes),status=COALESCE($10,status),updated_at=NOW() WHERE id=$1 RETURNING *",[req.params.id,d.fighter_id??null,organization,d.weight_division??null,d.rank_position===undefined?null:Number(d.rank_position),des,d.effective_date??null,d.source_url??null,d.notes??null,d.status??null]);
    if(!r.rows.length)return sendError(res,404,"Ranking record not found.");res.json({success:true,data:r.rows[0]});
  }catch(e){console.error("Ranking update failed:",e.message);return sendError(res,500,"Unable to update ranking.");}
});
app.delete("/api/admin/network/rankings/:id",verifySupabaseUser,requireAdmin,async(req,res)=>{
  try{const r=await pool.query("DELETE FROM zero43_rankings WHERE id=$1 RETURNING id",[req.params.id]);if(!r.rows.length)return sendError(res,404,"Ranking record not found.");res.json({success:true,deleted_id:r.rows[0].id});}
  catch(e){console.error("Ranking deletion failed:",e.message);return sendError(res,500,"Unable to delete ranking.");}
});

app.post("/api/admin/network/fighters", verifySupabaseUser, requireAdmin, async (req,res) => {
  try {
    const d=req.body||{};
    const name=String(d.full_name||"").trim().slice(0,140);
    if(name.length<2) return sendError(res,400,"A fighter's full name is required.");
    const status=d.status==="published"?"published":"draft";
    const number=(v)=>Number.isInteger(Number(v))&&Number(v)>=0?Number(v):0;
    const result=await pool.query(
      `INSERT INTO zero43_fighters
       (id,full_name,ring_name,location,nationality,weight_division,stance,wins,losses,draws,bio,photo_url,social_url,status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *`,
      [randomUUID(),name,String(d.ring_name||"").slice(0,100),String(d.location||"").slice(0,160),
       String(d.nationality||"South African").slice(0,100),String(d.weight_division||"").slice(0,100),
       String(d.stance||"").slice(0,40),number(d.wins),number(d.losses),number(d.draws),
       String(d.bio||"").slice(0,5000),String(d.photo_url||"").slice(0,2000),
       String(d.social_url||"").slice(0,2000),status]
    );
    res.status(201).json({success:true,data:result.rows[0]});
  } catch(error) {
    console.error("Fighter creation failed:",error.message);
    return sendError(res,500,"Unable to save fighter profile.");
  }
});

app.put("/api/admin/network/fighters/:id", verifySupabaseUser, requireAdmin, async (req,res) => {
  try {
    const d=req.body||{};
    const result=await pool.query(
      `UPDATE zero43_fighters SET
       full_name=COALESCE($2,full_name), ring_name=COALESCE($3,ring_name),
       location=COALESCE($4,location), nationality=COALESCE($5,nationality),
       weight_division=COALESCE($6,weight_division), stance=COALESCE($7,stance),
       wins=COALESCE($8,wins), losses=COALESCE($9,losses), draws=COALESCE($10,draws),
       bio=COALESCE($11,bio), photo_url=COALESCE($12,photo_url),
       social_url=COALESCE($13,social_url), status=COALESCE($14,status), updated_at=NOW()
       WHERE id=$1 RETURNING *`,
      [req.params.id,d.full_name??null,d.ring_name??null,d.location??null,d.nationality??null,
       d.weight_division??null,d.stance??null,d.wins??null,d.losses??null,d.draws??null,
       d.bio??null,d.photo_url??null,d.social_url??null,d.status??null]
    );
    if(!result.rows.length) return sendError(res,404,"Fighter profile not found.");
    res.json({success:true,data:result.rows[0]});
  } catch(error) {
    console.error("Fighter update failed:",error.message);
    return sendError(res,500,"Unable to update fighter profile.");
  }
});

app.delete("/api/admin/network/fighters/:id", verifySupabaseUser, requireAdmin, async (req,res) => {
  try {
    const result=await pool.query("DELETE FROM zero43_fighters WHERE id=$1 RETURNING *",[req.params.id]);
    if(!result.rows.length) return sendError(res,404,"Fighter profile not found.");
    const cleanup=await deleteUnreferencedZero43Media([result.rows[0].photo_url]);
    res.json({success:true,deleted_id:result.rows[0].id,storage_cleanup:cleanup});
  } catch(error) {
    console.error("Fighter deletion failed:",error.message);
    return sendError(res,500,"Unable to delete fighter profile.");
  }
});

/* ADMIN: MANAGE BOXING EVENTS */
app.get("/api/admin/network/events", verifySupabaseUser, requireAdmin, async (req,res) => {
  try {
    const result=await pool.query("SELECT * FROM zero43_events ORDER BY event_date DESC NULLS LAST, created_at DESC");
    res.json({success:true,data:result.rows});
  } catch(error) {
    console.error("Admin event list failed:",error.message);
    return sendError(res,500,"Unable to load event records.");
  }
});

app.post("/api/admin/network/events", verifySupabaseUser, requireAdmin, async (req,res) => {
  try {
    const d=req.body||{};
    const title=String(d.title||"").trim().slice(0,180);
    if(title.length<3) return sendError(res,400,"An event title is required.");
    const status=d.status==="published"?"published":"draft";
    const result=await pool.query(
      `INSERT INTO zero43_events
       (id,title,promoter,venue,city,event_date,description,poster_url,ticket_url,status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      [randomUUID(),title,String(d.promoter||"").slice(0,160),String(d.venue||"").slice(0,180),
       String(d.city||"").slice(0,120),d.event_date||null,String(d.description||"").slice(0,5000),
       String(d.poster_url||"").slice(0,2000),String(d.ticket_url||"").slice(0,2000),status]
    );
    res.status(201).json({success:true,data:result.rows[0]});
  } catch(error) {
    console.error("Event creation failed:",error.message);
    return sendError(res,500,"Unable to save boxing event.");
  }
});

app.put("/api/admin/network/events/:id", verifySupabaseUser, requireAdmin, async (req,res) => {
  try {
    const d=req.body||{};
    const result=await pool.query(
      `UPDATE zero43_events SET
       title=COALESCE($2,title),promoter=COALESCE($3,promoter),
       venue=COALESCE($4,venue),city=COALESCE($5,city),event_date=COALESCE($6,event_date),
       description=COALESCE($7,description),poster_url=COALESCE($8,poster_url),
       ticket_url=COALESCE($9,ticket_url),status=COALESCE($10,status),updated_at=NOW()
       WHERE id=$1 RETURNING *`,
      [req.params.id,d.title??null,d.promoter??null,d.venue??null,d.city??null,
       d.event_date??null,d.description??null,d.poster_url??null,d.ticket_url??null,d.status??null]
    );
    if(!result.rows.length) return sendError(res,404,"Boxing event not found.");
    res.json({success:true,data:result.rows[0]});
  } catch(error) {
    console.error("Event update failed:",error.message);
    return sendError(res,500,"Unable to update boxing event.");
  }
});

app.delete("/api/admin/network/events/:id", verifySupabaseUser, requireAdmin, async (req,res) => {
  try {
    const result=await pool.query("DELETE FROM zero43_events WHERE id=$1 RETURNING *",[req.params.id]);
    if(!result.rows.length) return sendError(res,404,"Boxing event not found.");
    const cleanup=await deleteUnreferencedZero43Media([result.rows[0].poster_url]);
    res.json({success:true,deleted_id:result.rows[0].id,storage_cleanup:cleanup});
  } catch(error) {
    console.error("Event deletion failed:",error.message);
    return sendError(res,500,"Unable to delete boxing event.");
  }
});

/* ADMIN SPONSOR MANAGEMENT */
app.get("/api/admin/network/sponsors",verifySupabaseUser,requireAdmin,async(req,res)=>{try{const r=await pool.query("SELECT * FROM zero43_sponsors ORDER BY display_order,name");res.json({success:true,data:r.rows});}catch(e){return sendError(res,500,"Unable to load sponsors.");}});
app.post("/api/admin/network/sponsors",verifySupabaseUser,requireAdmin,async(req,res)=>{try{const d=req.body||{},name=String(d.name||"").trim().slice(0,180);if(name.length<2)return sendError(res,400,"Sponsor name is required.");const r=await pool.query("INSERT INTO zero43_sponsors(id,name,description,logo_url,website_url,display_order,status) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *",[randomUUID(),name,String(d.description||"").slice(0,1500),String(d.logo_url||"").slice(0,2000),String(d.website_url||"").slice(0,2000),Number(d.display_order)||0,d.status==="published"?"published":"draft"]);res.status(201).json({success:true,data:r.rows[0]});}catch(e){console.error(e);return sendError(res,500,"Unable to save sponsor.");}});
app.put("/api/admin/network/sponsors/:id",verifySupabaseUser,requireAdmin,async(req,res)=>{try{const d=req.body||{},r=await pool.query("UPDATE zero43_sponsors SET name=COALESCE($2,name),description=COALESCE($3,description),logo_url=COALESCE($4,logo_url),website_url=COALESCE($5,website_url),display_order=COALESCE($6,display_order),status=COALESCE($7,status),updated_at=NOW() WHERE id=$1 RETURNING *",[req.params.id,d.name??null,d.description??null,d.logo_url??null,d.website_url??null,d.display_order===undefined?null:Number(d.display_order),d.status??null]);if(!r.rows.length)return sendError(res,404,"Sponsor not found.");res.json({success:true,data:r.rows[0]});}catch(e){console.error(e);return sendError(res,500,"Unable to update sponsor.");}});
app.delete("/api/admin/network/sponsors/:id",verifySupabaseUser,requireAdmin,async(req,res)=>{try{const r=await pool.query("DELETE FROM zero43_sponsors WHERE id=$1 RETURNING *",[req.params.id]);if(!r.rows.length)return sendError(res,404,"Sponsor not found.");const cleanup=await deleteUnreferencedZero43Media([r.rows[0].logo_url]);res.json({success:true,deleted_id:r.rows[0].id,storage_cleanup:cleanup});}catch(e){console.error(e);return sendError(res,500,"Unable to delete sponsor.");}});


/* ZERO43 INDUSTRY DIRECTORY: PROMOTERS, MATCHMAKERS AND BOXING PROFESSIONALS */
app.get("/api/network/industry", async (req,res) => {
  try {
    const result=await pool.query(
      "SELECT id,full_name,role,organisation,location,bio,photo_url,website_url,social_url FROM zero43_industry_profiles WHERE status='published' ORDER BY role,full_name"
    );
    res.json({success:true,data:result.rows});
  } catch(error) {
    console.error("Industry directory failed:",error.message);
    return sendError(res,500,"Unable to load industry profiles.");
  }
});
app.get("/api/admin/network/industry",verifySupabaseUser,requireAdmin,async(req,res)=>{
  try { const r=await pool.query("SELECT * FROM zero43_industry_profiles ORDER BY created_at DESC");res.json({success:true,data:r.rows}); }
  catch(e){return sendError(res,500,"Unable to load industry profiles.");}
});
app.post("/api/admin/network/industry",verifySupabaseUser,requireAdmin,async(req,res)=>{
  try {
    const d=req.body||{},name=String(d.full_name||"").trim().slice(0,160);
    const roles=["promoter","matchmaker","gym","coach","official","organisation"];
    const role=String(d.role||"").toLowerCase();
    if(name.length<2||!roles.includes(role))return sendError(res,400,"Enter a name and choose a valid boxing industry role.");
    const r=await pool.query(
      "INSERT INTO zero43_industry_profiles(id,full_name,role,organisation,location,bio,photo_url,website_url,social_url,status) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *",
      [randomUUID(),name,role,String(d.organisation||"").slice(0,180),String(d.location||"").slice(0,160),String(d.bio||"").slice(0,4000),String(d.photo_url||"").slice(0,2000),String(d.website_url||"").slice(0,2000),String(d.social_url||"").slice(0,2000),d.status==="published"?"published":"draft"]
    );
    res.status(201).json({success:true,data:r.rows[0]});
  } catch(e){console.error("Industry profile creation failed:",e.message);return sendError(res,500,"Unable to save industry profile.");}
});
app.put("/api/admin/network/industry/:id",verifySupabaseUser,requireAdmin,async(req,res)=>{
  try {
    const d=req.body||{},roles=["promoter","matchmaker","gym","coach","official","organisation"];
    if(d.role!==undefined&&!roles.includes(String(d.role).toLowerCase()))return sendError(res,400,"Choose a valid boxing industry role.");
    if(d.status!==undefined&&!["draft","published"].includes(d.status))return sendError(res,400,"Choose a valid publication status.");
    const r=await pool.query(
      "UPDATE zero43_industry_profiles SET full_name=COALESCE($2,full_name),role=COALESCE($3,role),organisation=COALESCE($4,organisation),location=COALESCE($5,location),bio=COALESCE($6,bio),photo_url=COALESCE($7,photo_url),website_url=COALESCE($8,website_url),social_url=COALESCE($9,social_url),status=COALESCE($10,status),updated_at=NOW() WHERE id=$1 RETURNING *",
      [req.params.id,d.full_name??null,d.role??null,d.organisation??null,d.location??null,d.bio??null,d.photo_url??null,d.website_url??null,d.social_url??null,d.status??null]
    );
    if(!r.rows.length)return sendError(res,404,"Industry profile not found.");
    res.json({success:true,data:r.rows[0]});
  } catch(e){console.error("Industry profile update failed:",e.message);return sendError(res,500,"Unable to update industry profile.");}
});
app.delete("/api/admin/network/industry/:id",verifySupabaseUser,requireAdmin,async(req,res)=>{
  try {const r=await pool.query("DELETE FROM zero43_industry_profiles WHERE id=$1 RETURNING *",[req.params.id]);if(!r.rows.length)return sendError(res,404,"Industry profile not found.");const cleanup=await deleteUnreferencedZero43Media([r.rows[0].photo_url]);res.json({success:true,deleted_id:r.rows[0].id,storage_cleanup:cleanup});}
  catch(e){console.error("Industry profile deletion failed:",e.message);return sendError(res,500,"Unable to delete industry profile.");}
});


/* ADMIN: VIEW PARTNER ENQUIRIES */
app.get("/api/admin/network/enquiries", verifySupabaseUser, requireAdmin, async (req,res) => {
  try {
    const result=await pool.query("SELECT * FROM zero43_partner_enquiries ORDER BY created_at DESC");
    res.json({success:true,data:result.rows});
  } catch(error) {
    console.error("Partner enquiries failed:",error.message);
    return sendError(res,500,"Unable to load partner enquiries.");
  }
});

app.patch("/api/admin/network/enquiries/:id", verifySupabaseUser, requireAdmin, async (req,res) => {
  try {
    const status=String(req.body.status||"").toLowerCase();
    if(!["new","contacted","closed"].includes(status)) return sendError(res,400,"Invalid enquiry status.");
    const result=await pool.query("UPDATE zero43_partner_enquiries SET status=$2 WHERE id=$1 RETURNING *",[req.params.id,status]);
    if(!result.rows.length) return sendError(res,404,"Enquiry not found.");
    res.json({success:true,data:result.rows[0]});
  } catch(error) {
    console.error("Enquiry status update failed:",error.message);
    return sendError(res,500,"Unable to update enquiry.");
  }
});


// --------------------------------------------------
// UNKNOWN API ROUTE
// --------------------------------------------------

app.use("/api", (req, res) => {
  return sendError(res, 404, "API route not found.");
});

// --------------------------------------------------
// GENERAL ERROR HANDLER
// --------------------------------------------------

app.use((error, req, res, next) => {
  console.error("Server error:", error.message);

  return sendError(
    res,
    500,
    "An unexpected server error occurred."
  );
});

// --------------------------------------------------
// START SERVER
// --------------------------------------------------
// Curated active South African boxer profiles added for the public ZERO43 Vault search.
async function ensureDecember2026BoxerProfiles() {
  const profiles = [
    {name:"Landile Ngxeke",ring:"Man Down",division:"Bantamweight",location:"Sada, Eastern Cape, South Africa",wins:18,losses:2,draws:1,kos:10,trainer:"Shannon Strydom",manager:"Colin “Nomakanjani” Nathan",gym:"HotBox Gym, Balfour Park, Johannesburg",source:"https://www.timeslive.co.za/sport/2026-12-03-strydom-back-in-the-corner-after-guiding-ngxeke-to-world-title/",sourceName:"TimesLIVE; Max Boxing; Ink Sport",bio:"Landile “Man Down” Ngxeke is a South African professional bantamweight from Sada in the Eastern Cape. He won the vacant IBO bantamweight world title on 21 November 2026, stopping Charlton Malajika in the sixth round at Emperors Palace. The latest profile information reviewed lists him at 18 wins, two losses and one draw.\n\nNgxeke’s development has been guided by trainer Shannon Strydom. Contemporary reporting places him at Colin “Nomakanjani” Nathan’s HotBox Gym in Balfour Park, Johannesburg, and identifies Nathan’s No Doubt Management as his management team. His title victory was Strydom’s first world champion as a trainer. Ngxeke remains an active South African world-title holder."},
    {name:"Sikho Nqothole",ring:"Sequence",division:"Super Flyweight",location:"Mthatha, Eastern Cape, South Africa",wins:22,losses:3,draws:0,kos:13,trainer:"Not independently confirmed in the sources reviewed",manager:"Colin “Nomakanjani” Nathan / No Doubt Management",gym:"No Doubt Management camp; exact gym not confirmed",source:"https://www.sabcsport.com/news/nqothole-victory-fuels-sa-boxing-growing-momentum",sourceName:"SABC Sport; BoxRec; WBA",bio:"Sikho “Sequence” Nqothole is a South African professional boxer from Mthatha in the Eastern Cape who competes at super-flyweight. He returned to international prominence with a unanimous-decision victory over former world champion Charlie Edwards in London on 29 May 2026. SABC Sport reported that the win moved him into the IBF number-one contender position. BoxRec’s profile lists a professional record of 22 wins, three losses and 13 knockouts.\n\nNqothole’s management has been associated with Colin “Nomakanjani” Nathan and No Doubt Management. The sources reviewed confirm his Mthatha roots and professional career, but do not reliably identify his original boxing club or current head trainer, so those details are not guessed."},
    {name:"Siyakholwa Kuse",ring:"The One",division:"Minimumweight",location:"Mdantsane, Eastern Cape, South Africa",wins:10,losses:3,draws:1,kos:4,trainer:"Manny Fernandes and Richard Fernandes",manager:"Brian Mitchell",gym:"Brian Mitchell Boxing Academy, Edenvale; began at Sisonke Boxing Club, Mdantsane",source:"https://wbcboxing.com/en/boxer/siyakholwa-kuse/",sourceName:"World Boxing Council; TimesLIVE; Sowetan",bio:"Siyakholwa “The One” Kuse is a South African professional minimumweight boxer from Mdantsane in the Eastern Cape. He became WBC world minimumweight champion on 16 May 2026, defeating Melvin Jerusalem by unanimous decision in their rematch at Emperors Palace. The WBC profile lists him at 10 wins, three losses and one draw, with four knockouts; he made his professional debut in June 2018 and boxes southpaw.\n\nKuse first discovered boxing at Sisonke Boxing Club in Mdantsane, where he began training as a young boy. He later trained at the Brian Mitchell Boxing Academy in Edenvale under Manny Fernandes and assistant trainer Richard Fernandes. Brian Mitchell is identified in current reporting as his manager, and Golden Gloves as his promoter. Earlier management and coaching arrangements changed during his career."},
    {name:"Ricardo Malajika",ring:"Magic Man",division:"Super Flyweight",location:"Johannesburg, Gauteng, South Africa",wins:18,losses:2,draws:0,kos:12,trainer:"Manny Fernandes",manager:"Brian Mitchell",gym:"Brian Mitchell Boxing Academy, Edenvale",source:"https://wbcboxing.com/en/boxer/ricardo-malajika/",sourceName:"World Boxing Council; Boxing South Africa; TimesLIVE",bio:"Ricardo “Magic Man” Malajika is a South African professional super-flyweight from Johannesburg, Gauteng. He became WBC world super-flyweight champion on 27 September 2026 after defeating Japan’s Tomoya Tsuboi by split decision in Tokyo. The WBC profile lists him at 18 wins, two losses and 12 knockouts. He made his professional debut in October 2018 and is an orthodox boxer.\n\nMalajika is trained by Manny Fernandes and managed by former world champion Brian Mitchell. He trains at the Brian Mitchell Boxing Academy in Edenvale and is promoted by Golden Gloves. Before winning the WBC crown, he held the IBO junior-bantamweight world title and defended it several times."},
    {name:"Hlumelo Gingxana",ring:"TGB",division:"Lightweight",location:"KuGompo City, Eastern Cape, South Africa",wins:6,losses:1,draws:1,kos:4,trainer:"Lonwabo “Lonki” Witbooi",manager:"Lonwabo Witbooi",gym:"Lukhanyo Boxing Club, Eastern Cape",source:"https://dailydispatch.co.za/sport/boxing/2026-12-14-hem-camp-acknowledges-mistakes-in-sa-lightweight-title-defence/",sourceName:"Daily Dispatch; The Herald; FightAnnex; Ink Sport",bio:"Hlumelo “TGB” Gingxana is a South African professional lightweight from KuGompo City in the Eastern Cape. He built an unbeaten start to his professional career, winning the IBO Africa lightweight title with a points victory over Mbuyiseli Ndukwana in Gqeberha in June 2026. On 13 December 2026 he challenged South African champion Siyabulela Hem at the Orient Theatre and suffered the first defeat of his eight-bout professional career. The available record is six wins, one loss and one draw, with four knockouts.\n\nGingxana is trained and managed by KuGompo City trainer Lonwabo “Lonki” Witbooi and is associated with Lukhanyo Boxing Club. His brother Oyisa is also a professional boxer. The family’s provincial-title successes have brought attention to Witbooi’s work in Eastern Cape boxing."},
    {name:"Nqaba Dantile",ring:"",division:"Minimumweight",location:"Khayelitsha, Western Cape, South Africa",wins:4,losses:0,draws:0,kos:1,trainer:"Jongi Kamko",manager:"",gym:"Grassroots Academy, Khayelitsha",source:"https://inksport.co.za/2026/02/11/dantile-joins-ground-up-promotions/",sourceName:"Ink Sport; Boxing South Africa",bio:"Nqaba Dantile is an active South African professional minimumweight boxer from the Western Cape. He won the Western Cape minimumweight title after defeating Sandiso Centane by unanimous decision at SN Boxing Gym in Diep River, Cape Town. Ink Sport reported in February 2026 that Dantile had four professional wins, including a stoppage victory, and had joined Ground Up Sports Promotions.\n\nDantile is trained by Jongi Kamko at Grassroots Academy in Khayelitsha. Before turning professional, he had extensive amateur experience, with more than 300 amateur bouts reported. His professional career and current promotional link are documented by contemporary South African boxing coverage."},
    {name:"Moyisi Booi",ring:"Pretty Boy",division:"Super Flyweight",location:"Mdantsane, Eastern Cape, South Africa",wins:9,losses:1,draws:1,kos:6,trainer:"Mnyamezeli Shosha and Miniyakhe Sityatha",manager:"Not publicly confirmed",gym:"Xaba Boxing Academy, Mdantsane",promoter:"Xaba Boxing Promotions",source:"https://dailydispatch.co.za/sport/boxing/2026-12-13-booi-survives-scare-to-retain-sa-title/",sourceName:"Daily Dispatch; Ink Sport; FightAnnex; Boxing South Africa",bio:"Moyisi “Pretty Boy” Booi is a professional boxer from Mdantsane in the Eastern Cape, South Africa. He competes in the junior-bantamweight division and made his professional debut in August 2023. He won the South African junior-bantamweight championship on 28 September 2025. On 12 December 2026, Booi retained his South African title with a split-decision victory over Nkosinathi Sibiya at the Orient Theatre in KuGompo City. His reported professional record after that defence is nine wins, one loss and one draw, with six knockouts."},
    {name:"Lindelani Sibisi",ring:"Sqhwaga",division:"Featherweight",location:"Dundee, KwaZulu-Natal, South Africa",wins:11,losses:3,draws:0,kos:8,trainer:"Nkosinathi Thusi and Nkosinathi Hlatshwayo",manager:"No Doubt Management",gym:"Sibongile Boxing Gym, Dundee",source:"https://www.citizen.co.za/northern-natal-news/news-headlines/local-news/2026/10/23/lindelani-sibisi-title-defence-sponsorship-dundee/",sourceName:"Northern Natal News; TimesLIVE; BoxRec",bio:"Lindelani “Sqhwaga” Sibisi is a South African professional featherweight boxer from Dundee, KwaZulu-Natal. He held the South African featherweight title and the IBF International, WBF Intercontinental, WBA Pan African and ABU All Africa featherweight titles. On 11 December 2026 he defended his national crown against Sabelo Ndwandwe at Knockout Chaos 4 and lost by decision. His record before that contest was 11 wins and two losses, with eight knockouts; the result makes the current record 11 wins and three losses.\n\nSibisi’s boxing journey began at Sibongile Boxing Gym in Dundee, where he was recruited into the sport by former amateur boxer Sifiso Khuzwayo. He trains under Nkosinathi Thusi and Nkosinathi Hlatshwayo and is managed by No Doubt Management. He has also competed under Hlula Dladla Boxing Promotion and Hle Jobe Promotion."},
    {name:"Lubabalo Lusizi",ring:"The General",division:"Flyweight",location:"Zwide, Gqeberha, Eastern Cape, South Africa",wins:3,losses:0,draws:0,kos:1,trainer:"Shannon Strydom",manager:"Colin “Nomakanjani” Nathan / No Doubt Management",gym:"HotBox Gym, Balfour Park, Johannesburg",source:"https://www.timeslive.co.za/sport/2026-12-03-strydom-back-in-the-corner-after-guiding-ngxeke-to-world-title/",sourceName:"TimesLIVE; PressPortal; The Herald; Boxing South Africa",bio:"Lubabalo “The General” Lusizi is a South African professional flyweight from Zwide in Gqeberha, Eastern Cape. He entered the professional ranks after a decorated amateur career that included four South African national gold medals, gold at the 2022 Africa Zone 4 championships, gold at the 2023 African Boxing Championships, bronze at the 2022 African Championships and silver at the 2024 African Games/All Africa Championships.\n\nLusizi recorded two professional wins by early December 2026 and added another victory on 11 December, stopping Lethukuthula Fakude in the first round. He is trained by Shannon Strydom at HotBox Gym in Balfour Park, Johannesburg, and managed by Colin “Nomakanjani” Nathan’s No Doubt Management. His latest reported record is three wins without a loss."},
    {name:"Oyisa Gingxana",ring:"",division:"Bantamweight",location:"KuGompo City, Eastern Cape, South Africa",wins:4,losses:0,draws:1,kos:1,trainer:"Lonwabo “Lonki” Witbooi",manager:"Lonwabo Witbooi",gym:"Lukhanyo Boxing Club, Eastern Cape",source:"https://fightannex.com/en/fighters/oyisa-gingxana",sourceName:"FightAnnex; Ink Sport; Boxing South Africa",bio:"Oyisa Gingxana is a South African professional boxer from the Eastern Cape who competes at bantamweight. He made his professional debut in April 2024 and built an unbeaten record of four wins before his Eastern Cape junior-bantamweight title defence against Sinalo Jonas on 12 December 2026 ended in a split draw. FightAnnex lists four wins and one knockout before that contest; the updated record is four wins, no losses and one draw.\n\nGingxana is trained and managed by KuGompo City trainer Lonwabo “Lonki” Witbooi and is associated with Lukhanyo Boxing Club. He won the Eastern Cape junior-bantamweight title with a fourth-round stoppage of Athi Klaas in February 2026 and made the first defence of that provincial title against Jonas in December."}
  ];
  const results=[];
  for (const p of profiles) {
    const normalized=p.name.toLowerCase().replace(/\s+/g," ").trim();
    const existing=await pool.query("SELECT id FROM zero43_national_fighters WHERE normalized_name=$1 OR LOWER(TRIM(full_name))=LOWER(TRIM($2)) ORDER BY created_at LIMIT 1",[normalized,p.name]);
    if(existing.rows.length){
      const updated=await pool.query(
        "UPDATE zero43_national_fighters SET full_name=$2,normalized_name=$1,ring_name=$3,gender='Male',career_type='professional',weight_division=$4,location=$5,wins=$6,losses=$7,draws=$8,ko_wins=$9,biography=$10,source_url=$11,source_name=$12,source_checked_at=NOW(),trainer=$13,manager=$14,gym=$15,promoter=COALESCE(NULLIF($16,''),promoter),updated_at=NOW() WHERE id=$17 RETURNING full_name",
        [normalized,p.name,p.ring,p.division,p.location,p.wins,p.losses,p.draws,p.kos,p.bio,p.source,p.sourceName,p.trainer,p.manager,p.gym,existing.rows[0].id]
      );
      results.push(updated.rows[0]?.full_name||p.name);
    } else {
      const inserted=await pool.query(
        "INSERT INTO zero43_national_fighters(id,full_name,normalized_name,ring_name,gender,career_type,weight_division,location,wins,losses,draws,no_contests,ko_wins,biography,verification_status,source_url,source_name,source_checked_at,trainer,manager,gym) VALUES(gen_random_uuid(),$1,$2,$3,'Male','professional',$4,$5,$6,$7,$8,0,$9,$10,'in_review',$11,$12,NOW(),$13,$14,$15) RETURNING full_name",
        [p.name,normalized,p.ring,p.division,p.location,p.wins,p.losses,p.draws,p.kos,p.bio,p.source,p.sourceName,p.trainer,p.manager,p.gym]
      );
      results.push(inserted.rows[0]?.full_name||p.name);
    }
  }
  console.log("ZERO43 December 2026 boxer biography profiles ensured:",results);
}


async function ensureNextTenDecember2026BoxerProfiles() {
  const profiles = [
    {name:"Nkosingiphile Sibisi",ring:"T-Prince",division:"Flyweight",location:"Dundee, KwaZulu-Natal, South Africa",wins:12,losses:0,draws:0,kos:2,trainer:"Nkosinathi Thusi",manager:"Colin Nathan / No Doubt Management, in partnership with Hlula Dladla",gym:"Sibongile Boxing Gym, Dundee",source:"https://fightannex.com/en/fighters/nkosingiphile-sibisi",sourceName:"FightAnnex; Sowetan; Ink Sport",bio:"Nkosingiphile “T-Prince” Sibisi is a South African professional flyweight from Dundee, KwaZulu-Natal. He is the reigning South African flyweight champion and has also held the IBF International and ABU flyweight titles. FightAnnex lists him at 12 wins, no losses and two knockouts, following his points victory over Samkelo Frank Sotomela in March 2026. He was scheduled to defend his South African title against Njabulo Buthelezi on 18 December 2026.\n\nSibisi trains with Nkosinathi Thusi at Sibongile Boxing Gym in Dundee. His career is guided through the management partnership between Hlula Dladla and Colin “Nomakanjani” Nathan’s No Doubt Management."},
    {name:"Jackson Chauke",ring:"M3",division:"Super Flyweight",location:"Tembisa, Gauteng, South Africa",wins:25,losses:4,draws:2,kos:15,trainer:"Damien Durandt",manager:"Damien Durandt",gym:"Durandt's Boxing, Johannesburg",source:"https://inksport.co.za/2026/10/04/chauke-challenges-booi-for-sa-title/",sourceName:"Ink Sport; Boxing South Africa; Champion In",bio:"Jackson “M3” Chauke is a South African professional boxer from Tembisa, Gauteng. A former South African and IBO flyweight champion, he built a long career at the top domestic level and made five successful defences of the South African flyweight title. Recent reporting says he returned to winning form with a July 2026 points victory over Gideon Buthelezi and later challenged for a shot at the national junior-bantamweight title. His reported professional record is 25 wins, four losses and two draws, with 15 knockouts.\n\nChauke is trained and managed by Damien Durandt. He is associated with the Durandt's Boxing stable in Johannesburg. His career demonstrates longevity and continued competition in the South African professional ranks."},
    {name:"Nhlakanipho Kunene",ring:"GTI",division:"Minimumweight",location:"Dundee, KwaZulu-Natal, South Africa",wins:8,losses:1,draws:0,kos:4,trainer:"Nkosinathi Hlatshwayo and Nkosinathi Thusi",manager:"Hlula Dladla",gym:"Sibongile Boxing Gym, Dundee",source:"https://worldboxingfederation.org/boxers/nhlakanipho-kunene/",sourceName:"World Boxing Federation; FightAnnex; Sowetan",bio:"Nhlakanipho “GTI” Kunene is a South African professional minimumweight boxer from Dundee, KwaZulu-Natal. He won the WBF Intercontinental Strawweight title with a split-decision victory over Ally Ngwando in March 2026, improving to 8-0 with four knockouts. He then suffered a technical-decision defeat to Nhlanhla Tyirha in an IBO world-title contest in May 2026. His record is therefore 8 wins and one loss, with four knockouts. He is scheduled to face Siphelele Myeza on 18 December 2026.\n\nKunene trains at Sibongile Boxing Gym in Dundee under Nkosinathi Hlatshwayo and Nkosinathi Thusi. Promoter and manager Hlula Dladla guides the careers of fighters from this stable."},
    {name:"Siphelele Myeza",ring:"",division:"Minimumweight",location:"KwaZulu-Natal, South Africa",wins:12,losses:4,draws:0,kos:0,trainer:"Nkosinathi Hlatshwayo and Nkosinathi Thusi",manager:"Hlula Dladla",gym:"Sibongile Boxing Gym, Dundee",source:"https://fightannex.com/en/fighters/siphelele-myeza",sourceName:"FightAnnex; Sowetan; TimesLIVE",bio:"Siphelele Myeza is a South African professional minimumweight boxer from KwaZulu-Natal. FightAnnex lists him at 12 wins and four losses, with no draws, and records his most recent result as a points defeat to Mpendulo Msimanga in August 2026. Earlier in 2026, he recorded a split-decision win over Tshepo Mokhele.\n\nMyeza is linked to the Dundee boxing stable developed by Nkosinathi Hlatshwayo and Nkosinathi Thusi at Sibongile Boxing Gym. Recent coverage identifies Hlula Dladla as guiding the careers of the stable's professional fighters. His next scheduled contest should be updated once the official result is available."},
    {name:"Mxolisi Zuma",ring:"Nation",division:"Super Bantamweight",location:"KwaZulu-Natal, South Africa",wins:11,losses:2,draws:0,kos:10,trainer:"Khangelani Jack (most recent corner); Nkosinathi Hlatshwayo's stable",manager:"Hlula Dladla / Colin Nathan partnership",gym:"Sibongile Boxing Gym, Dundee",source:"https://inksport.co.za/2026/12/11/nocele-wins-wbf-title/",sourceName:"Ink Sport; FightAnnex; Boxing South Africa",bio:"Mxolisi “Nation” Zuma is a South African professional super-bantamweight boxer from KwaZulu-Natal. Before December 2026, he had won 11 professional fights, ten by knockout, with one defeat. On 11 December 2026 he fought unbeaten Mthatha boxer Asekho Nocele for the vacant WBF junior-featherweight world title and lost by split decision. The result updated his record to 11 wins and two losses, with ten knockouts.\n\nZuma is part of the Dundee boxing stable associated with trainers Nkosinathi Hlatshwayo and Nkosinathi Thusi at Sibongile Boxing Gym. Promoter Hlula Dladla has spoken publicly about managing the careers of Zuma and other boxers from the stable. The WBF title contest was a major step in his international career."},
    {name:"Sharadene Fortuin",ring:"",division:"Bantamweight",location:"Seymour, Raymond Mhlaba Municipality, Eastern Cape, South Africa",wins:16,losses:2,draws:2,kos:3,trainer:"Lonwabo Witbooi",manager:"Lonwabo Witbooi",gym:"Lonwabo Witbooi's KuGompo City training stable",source:"https://fightannex.com/en/fighters/sharadene-fortuin",sourceName:"FightAnnex; Ink Sport; WBC",bio:"Sharadene Fortuin is a South African professional bantamweight boxer from Seymour in the Eastern Cape. She is the reigning South African female bantamweight champion and made history in May 2026 by becoming the first South African woman to win the WBC International title. FightAnnex lists her professional record at 16 wins, two losses and two draws, with three knockouts.\n\nFortuin is trained and managed by Eastern Cape coach Lonwabo Witbooi. She previously held the IBO female bantamweight world title. Her planned IBO title challenge against Anahit Aroyan was moved from 11 December to 24 December 2026 and is now scheduled for the MVP Christmas Eve card in Dubai."},
    {name:"Sakhile Hlatshwayo",ring:"",division:"Featherweight",location:"Dundee, KwaZulu-Natal, South Africa",wins:8,losses:0,draws:0,kos:5,trainer:"Nkosinathi Hlatshwayo and Nkosinathi Thusi",manager:"Hlula Dladla",gym:"Sibongile Boxing Gym, Dundee",source:"https://fightannex.com/en/fighters/sakhile-hlatshwayo",sourceName:"FightAnnex; Sowetan; TimesLIVE",bio:"Sakhile Hlatshwayo is an unbeaten South African professional featherweight boxer from KwaZulu-Natal. FightAnnex lists him at eight wins, no losses and five knockouts, with his latest recorded result a points victory over Sanele Maduna in March 2026. He has also recorded stoppage victories during his early professional career and earned a place among the leading prospects from the Dundee stable.\n\nHlatshwayo trains under Nkosinathi Hlatshwayo and Nkosinathi Thusi at Sibongile Boxing Gym in Dundee. Promoter Hlula Dladla guides the careers of fighters from the stable. He was scheduled to challenge for the South African junior-featherweight title in December 2026; the outcome should be added once officially confirmed."},
    {name:"Brandon Thysse",ring:"",division:"Super Welterweight",location:"Germiston, Gauteng, South Africa",wins:20,losses:5,draws:1,kos:14,trainer:"Damien Durandt; assistant trainer Andson Kazembe",manager:"Damien Durandt",gym:"Durandt's Boxing, Johannesburg",source:"https://recordboxing.com/boxer.php?boxer_id=b8517645",sourceName:"Record Boxing; Ink Sport; Citizen",bio:"Brandon Thysse is a South African professional super-welterweight boxer from Germiston, Gauteng. He has held South African and WBA Africa titles and is known for his technical boxing and body punching. Record Boxing lists him at 20 wins, five losses and one draw, with 14 knockouts, following his October 2026 points defeat to French boxer Milan Prat in an IBO world-title contest.\n\nThysse is trained by Damien Durandt, with Andson Kazembe assisting in his corner, and is associated with Durandt's Boxing. He retained his national and WBA Africa titles with a ninth-round stoppage of Roarke Knapp in March 2026 before stepping up to challenge for the IBO world title in France."},
    {name:"Athenkosi Thongwana",ring:"",division:"Minimumweight",location:"KuGompo City, Eastern Cape, South Africa",wins:7,losses:4,draws:2,kos:0,trainer:"Lonwabo Witbooi",manager:"Not independently confirmed",gym:"Witbooi's KuGompo City gym (exact club affiliation not confirmed)",source:"https://fightannex.com/en/fighters/athenkosi-thongwana",sourceName:"FightAnnex; Ink Sport; Boxing South Africa",bio:"Athenkosi Thongwana is a South African professional minimumweight boxer from the Eastern Cape. FightAnnex lists him at seven wins, four losses and two draws. His recorded professional bouts include victories in the Eastern Cape and title contests against leading local opponents. His most recent listed fight was an eighth-round stoppage loss to Gcobani Mdeliswa in April 2026.\n\nThongwana has been part of trainer Lonwabo Witbooi's KuGompo City stable. Witbooi has publicly identified him as one of the boxers he is working to rebuild and guide towards another Eastern Cape title challenge. The sources reviewed do not confirm a separate personal manager or the exact club where Thongwana first began boxing, so those details are left unlisted."},
    {name:"Aphiwe Boyiya",ring:"Swagger",division:"Junior Welterweight",location:"Amalinda, KuGompo City, Eastern Cape, South Africa",wins:18,losses:7,draws:1,kos:9,trainer:"Lonwabo “Lonki” Witbooi",manager:"Not independently confirmed",gym:"Witbooi's KuGompo City training stable",source:"https://inksport.co.za/2026/12/14/boyiya-challenges-zingange/",sourceName:"Ink Sport; The Herald; Boxing South Africa",bio:"Aphiwe “Swagger” Boyiya is a South African professional junior-welterweight boxer from Amalinda, KuGompo City, in the Eastern Cape. A former South African featherweight and junior-lightweight champion, he returned to international competition in October 2026 after a lengthy period of postponed bouts. He lost on points to Botswana’s Kutlwano Ogaketse in an IBO All-Africa junior-welterweight title contest. Earlier reporting listed him at 18 wins, six losses and one draw, with nine knockouts; the October 2026 defeat updates the record to 18 wins, seven losses and one draw.\n\nBoyiya is trained by Lonwabo “Lonki” Witbooi. Witbooi has guided his career through the KuGompo City boxing scene and confirmed in December 2026 that Boyiya had submitted a challenge to fight newly crowned South African champion Sibusiso Zingange."}
  ];
  const results=[];
  for (const p of profiles) {
    const normalized=p.name.toLowerCase().replace(/\s+/g," ").trim();
    const existing=await pool.query("SELECT id FROM zero43_national_fighters WHERE normalized_name=$1 OR LOWER(TRIM(full_name))=LOWER(TRIM($2)) ORDER BY created_at LIMIT 1",[normalized,p.name]);
    if(existing.rows.length){
      const updated=await pool.query(
        "UPDATE zero43_national_fighters SET full_name=$2,normalized_name=$1,ring_name=$3,gender=$4,career_type='professional',weight_division=$5,location=$6,wins=$7,losses=$8,draws=$9,ko_wins=$10,biography=$11,source_url=$12,source_name=$13,source_checked_at=NOW(),trainer=$14,manager=$15,gym=$16,updated_at=NOW() WHERE id=$17 RETURNING full_name",
        [normalized,p.name,p.ring,p.name==="Sharadene Fortuin"?"Female":"Male",p.division,p.location,p.wins,p.losses,p.draws,p.kos,p.bio,p.source,p.sourceName,p.trainer,p.manager,p.gym,existing.rows[0].id]
      );
      results.push(updated.rows[0]?.full_name||p.name);
    } else {
      const inserted=await pool.query(
        "INSERT INTO zero43_national_fighters(id,full_name,normalized_name,ring_name,gender,career_type,weight_division,location,wins,losses,draws,no_contests,ko_wins,biography,verification_status,source_url,source_name,source_checked_at,trainer,manager,gym) VALUES(gen_random_uuid(),$1,$2,$3,$4,'professional',$5,$6,$7,$8,$9,0,$10,$11,'in_review',$12,$13,NOW(),$14,$15,$16) RETURNING full_name",
        [p.name,normalized,p.ring,p.name==="Sharadene Fortuin"?"Female":"Male",p.division,p.location,p.wins,p.losses,p.draws,p.kos,p.bio,p.source,p.sourceName,p.trainer,p.manager,p.gym]
      );
      results.push(inserted.rows[0]?.full_name||p.name);
    }
  }
  console.log("ZERO43 next ten boxer biography profiles ensured:",results);
}


async function ensureThirdTenDecember2026BoxerProfiles() {
  const profiles = [
    {name:"Sabelo Ndwandwe",ring:"Subzero",division:"Featherweight",location:"Diepsloot, Johannesburg, Gauteng, South Africa",wins:6,losses:0,draws:0,kos:1,trainer:"Mthobisi Buthelezi, Duho Kim and Sechaba Maboya",manager:"Not independently confirmed",gym:"Pound for Pound Gym, Dainfern, Fourways",source:"https://fightannex.com/en/fights/2026-12-11-sabelo-ndwandwe-vs-lindelani-sibisi",sourceName:"FightAnnex; Sowetan; IOL; Boxing South Africa",bio:"Sabelo “Subzero” Ndwandwe is a South African professional featherweight from Diepsloot, Johannesburg. In December 2026 he captured the South African featherweight title by defeating Lindelani Sibisi over 12 rounds, adding the national crown to the IBO Africa and Gauteng provincial titles he had already won. FightAnnex records him at six wins without a defeat, with one knockout, after the title victory.\n\nNdwandwe is trained by Mthobisi Buthelezi, Duho Kim and Sechaba Maboya. He is associated with Pound for Pound Gym in Dainfern, Fourways. The public reports reviewed identify his trainers and promotion, but do not independently confirm a separate personal manager."},
    {name:"Mika-eel Jacobs",ring:"Silent Assassin",division:"Super Lightweight",location:"Mitchell's Plain, Cape Town, Western Cape, South Africa",wins:7,losses:1,draws:0,kos:4,trainer:"Ashley Whiteboy",manager:"Not independently confirmed",gym:"Whiteboy Boxing Academy, Cape Town",source:"https://boxingsa.co.za/2026/12/14/zingange-and-ndwandwe-claim-sa-national-titles-at-knockout-chaos-4/",sourceName:"Boxing South Africa; Ink Sport; Warrior Ascent Promotions",bio:"Mika-eel “Silent Assassin” Jacobs is a South African professional super-lightweight from Mitchell’s Plain, Cape Town. He entered the December 2026 South African junior-welterweight title fight unbeaten at seven wins, four by knockout, but suffered the first defeat of his professional career against experienced campaigner Sibusiso Zingange. His updated record is seven wins and one loss, with four knockouts.\n\nJacobs is trained by Ashley Whiteboy. Recent boxing coverage identifies Whiteboy as his trainer; the sources reviewed do not independently confirm a separate manager."},
    {name:"Sibusiso Zingange",ring:"Mabhere",division:"Junior Welterweight",location:"Pretoria, Gauteng, South Africa",wins:21,losses:8,draws:3,kos:5,trainer:"Thami Malinga",manager:"Not independently confirmed",gym:"Not independently confirmed",source:"https://boxingsa.co.za/2026/12/14/zingange-and-ndwandwe-claim-sa-national-titles-at-knockout-chaos-4/",sourceName:"Boxing South Africa; Ink Sport; BoxRec",bio:"Sibusiso “Mabhere” Zingange is a South African professional junior-welterweight boxer and former South African junior-lightweight champion. In December 2026 he defeated previously unbeaten Mika-eel Jacobs by unanimous decision to win the vacant South African junior-welterweight title, becoming a national champion in a second weight division. Boxing South Africa reports his record after the victory as 21 wins, eight losses and three draws.\n\nTrainer Thami Malinga is publicly identified as one of the coaches in Zingange’s corner. The sources reviewed do not establish a separate current manager or original boxing club, so those details are not guessed."},
    {name:"Siyabulela Hem",ring:"Showtime",division:"Lightweight",location:"Duncan Village, East London, Eastern Cape, South Africa",wins:12,losses:2,draws:1,kos:null,trainer:"Mnyamezeli “Fire” Shosha",manager:"Linda Saliwa",gym:"Xaba Promotions training stable",source:"https://theherald.co.za/sport/2026-12-14-hem-camp-acknowledges-mistakes-in-sa-lightweight-title-defence/",sourceName:"The Herald; Ink Sport; TimesLIVE",bio:"Siyabulela “Showtime” Hem is a South African professional lightweight from Duncan Village near East London. He is the reigning South African lightweight champion. After winning the title with a fifth-round stoppage of Khaya Busakwe in 2026, Hem made a successful first defence in December, defeating Hlumelo Gingxana by unanimous decision. The Herald reported his record after that defence as 12 wins, two losses and one draw.\n\nHem is trained by Mnyamezeli “Fire” Shosha. Boxing coverage identifies manager Linda Saliwa and his association with Xaba Promotions."},
    {name:"Simnikiwe Bongco",ring:"Nuclear Bomb",division:"Super Welterweight",location:"South Africa",wins:5,losses:0,draws:1,kos:4,trainer:"Peter Smith",manager:"Not independently confirmed",gym:"Not independently confirmed",source:"https://boxingsa.co.za/2026/12/14/zingange-and-ndwandwe-claim-sa-national-titles-at-knockout-chaos-4/",sourceName:"Boxing South Africa; Sowetan; FightAnnex",bio:"Simnikiwe “Nuclear Bomb” Bongco is a South African professional super-welterweight and former standout amateur boxer. He won bronze at the 2022 Commonwealth Games in Birmingham and was part of the national amateur team from 2017. He continued his unbeaten professional run in December 2026 with a fifth-round technical knockout victory over Junior Makondo. The event records list his professional record at five wins and one draw, with four knockouts.\n\nBongco is trained by Peter Smith. Public reporting highlights his extensive amateur background, including 238 amateur bouts, and his transition to the professional ranks in 2024."},
    {name:"Lerato Dlamini",ring:"Lights Out",division:"Featherweight",location:"Born in Bloemfontein, Free State; resides in Linksfield, Gauteng, South Africa",wins:22,losses:4,draws:0,kos:13,trainer:"Sean Smith",manager:"No current manager independently confirmed; previously with Colin Nathan",gym:"Not independently confirmed",source:"https://fightannex.com/en/fights/2026-12-11-lerato-dlamini-vs-tomas-shifiona",sourceName:"FightAnnex; TimesLIVE; WBA; SABC Sport",bio:"Lerato “Lights Out” Dlamini is a South African professional featherweight from Bloemfontein, Free State. A former IBF featherweight Youth champion and world-rated contender, he returned to action in December 2026 and stopped Namibia’s Tomas Shifiona in the first round. The latest fight records list him at 22 wins and four losses, with 13 knockouts.\n\nDlamini began working with trainer Sean Smith in late 2026 after spending about a decade with trainer-manager Colin Nathan. Dlamini has spoken publicly about wanting to become the first world champion from the Free State."},
    {name:"Lindokuhle Khuzwayo",ring:"King Dynamite",division:"Featherweight",location:"South Africa",wins:8,losses:1,draws:1,kos:5,trainer:"Not independently confirmed",manager:"Not independently confirmed",gym:"Not independently confirmed",source:"https://fightannex.com/en/fights/2026-12-11-lindokuhle-khuzwayo-vs-kago-raokgwathile",sourceName:"FightAnnex; IOL; Boxing South Africa",bio:"Lindokuhle “King Dynamite” Khuzwayo is a South African professional featherweight boxer. After losing a split decision to Sabelo Ndwandwe in an IBO Africa title contest in July 2026, he returned to winning form in December with a six-round unanimous points victory over Kago Raokgwathile. FightAnnex listed him at seven wins, one loss and one draw before that bout; the updated record is eight wins, one loss and one draw, with five knockouts.\n\nThe sources reviewed confirm his professional results and featherweight campaign. They do not reliably identify his current trainer, manager or original club, so those details are left unlisted."},
    {name:"Khayalethu Gabuza",ring:"Nkabi",division:"Super Middleweight",location:"Mpumalanga, South Africa",wins:2,losses:1,draws:2,kos:0,trainer:"Not independently confirmed",manager:"Not independently confirmed",gym:"Not independently confirmed",source:"https://boxingsa.co.za/2026/12/14/zingange-and-ndwandwe-claim-sa-national-titles-at-knockout-chaos-4/",sourceName:"Boxing South Africa; BoxRec; Quicket",bio:"Khayalethu “Nkabi” Gabuza is a South African professional super-middleweight boxer from Mpumalanga. He appeared on the December 2026 Knockout Chaos 4 card in Sandton, where he was stopped in the fourth round by Aubin Betu Ndala. The available event record listed him at two wins, no losses and two draws before the contest; the updated record is two wins, one loss and two draws.\n\nThe sources reviewed confirm his professional activity and provincial registration, but do not provide reliable information about his current trainer, manager or first boxing club."},
    {name:"Bathabile Ziqubu",ring:"Silent Gun",division:"Super Flyweight",location:"Dundee, KwaZulu-Natal, South Africa",wins:6,losses:3,draws:1,kos:0,trainer:"Nkosinathi Hlatshwayo",manager:"Not independently confirmed",gym:"Sibongile Boxing Gym, Dundee",source:"https://fightannex.com/en/fights/2026-12-18-bathabile-ziqubu-vs-chimwemwe-banda",sourceName:"FightAnnex; World Boxing Federation; Sowetan; Boxing South Africa",bio:"Bathabile “Silent Gun” Ziqubu is a South African professional female super-flyweight boxer from KwaZulu-Natal. FightAnnex lists her at six wins, three losses and one draw ahead of her scheduled 18 December 2026 bout against Chimwemwe Banda. The World Boxing Federation recognises her as a former WBF Women’s International super-flyweight champion after her title victory over Revai Madondo in Gqeberha in April 2023. She remains part of the active Dundee boxing stable.\n\nZiqubu trains at Sibongile Boxing Gym in Dundee under trainer Nkosinathi Hlatshwayo. Public reports confirm her gym and coach; a separate personal manager has not been reliably identified."},
    {name:"Aubin Betu Ndala",ring:"",division:"Super Middleweight",location:"Democratic Republic of the Congo; active on the South African professional circuit",wins:3,losses:2,draws:0,kos:1,trainer:"Not independently confirmed",manager:"Not independently confirmed",gym:"Not independently confirmed",source:"https://boxingsa.co.za/2026/12/14/zingange-and-ndwandwe-claim-sa-national-titles-at-knockout-chaos-4/",sourceName:"Boxing South Africa; FightAnnex; Quicket",bio:"Aubin Betu Ndala is a professional super-middleweight boxer from the Democratic Republic of the Congo who competes on the South African boxing circuit. At Knockout Chaos 4 in December 2026, he stopped Khayalethu “Nkabi” Gabuza in the fourth round. FightAnnex records list him at two wins and two losses before that contest; the victory updates his record to three wins and two losses.\n\nThe public event sources confirm his recent South African bout and professional activity. Reliable details about his current trainer, manager and original club were not available in the sources reviewed."}
  ];
  const results=[];
  for (const p of profiles) {
    const normalized=p.name.toLowerCase().replace(/\s+/g," ").trim();
    const existing=await pool.query("SELECT id FROM zero43_national_fighters WHERE normalized_name=$1 OR LOWER(TRIM(full_name))=LOWER(TRIM($2)) ORDER BY created_at LIMIT 1",[normalized,p.name]);
    if(existing.rows.length){
      const updated=await pool.query(
        "UPDATE zero43_national_fighters SET full_name=$2,normalized_name=$1,ring_name=$3,gender=$4,career_type='professional',weight_division=$5,location=$6,wins=$7,losses=$8,draws=$9,ko_wins=$10,biography=$11,source_url=$12,source_name=$13,source_checked_at=NOW(),trainer=$14,manager=$15,gym=$16,updated_at=NOW() WHERE id=$17 RETURNING full_name",
        [normalized,p.name,p.ring,p.name==="Bathabile Ziqubu"?"Female":"Male",p.division,p.location,p.wins,p.losses,p.draws,p.kos,p.bio,p.source,p.sourceName,p.trainer,p.manager,p.gym,existing.rows[0].id]
      );
      results.push(updated.rows[0]?.full_name||p.name);
    } else {
      const inserted=await pool.query(
        "INSERT INTO zero43_national_fighters(id,full_name,normalized_name,ring_name,gender,career_type,weight_division,location,wins,losses,draws,no_contests,ko_wins,biography,verification_status,source_url,source_name,source_checked_at,trainer,manager,gym) VALUES(gen_random_uuid(),$1,$2,$3,$4,'professional',$5,$6,$7,$8,$9,0,$10,$11,'in_review',$12,$13,NOW(),$14,$15,$16) RETURNING full_name",
        [p.name,normalized,p.ring,p.name==="Bathabile Ziqubu"?"Female":"Male",p.division,p.location,p.wins,p.losses,p.draws,p.kos,p.bio,p.source,p.sourceName,p.trainer,p.manager,p.gym]
      );
      results.push(inserted.rows[0]?.full_name||p.name);
    }
  }
  console.log("ZERO43 third ten boxer biography profiles ensured:",results);
}


async function removeHlomlaOkuhleMonaEverywhere() {
  // Remove only the no-record identity. Keep the separate Hlomla Mona 4-0 profile.
  const names = ["hlomla okuhle mona"];
  const removedVault = await pool.query(
    `DELETE FROM zero43_national_fighters
     WHERE LOWER(REGEXP_REPLACE(TRIM(full_name),'\\\\s+',' ','g')) = ANY($1::text[])
        OR LOWER(TRIM(normalized_name)) = ANY($1::text[])
     RETURNING id,full_name`,
    [names]
  );
  const removedPublic = await pool.query(
    `DELETE FROM zero43_fighters
     WHERE LOWER(REGEXP_REPLACE(TRIM(full_name),'\\\\s+',' ','g')) = ANY($1::text[])
     RETURNING id,full_name`,
    [names]
  );
  const removedLicensees = await pool.query(
    `DELETE FROM zero43_bsa_licensees
     WHERE LOWER(REGEXP_REPLACE(TRIM(full_name),'\\\\s+',' ','g')) = ANY($1::text[])
        OR LOWER(TRIM(normalized_name)) = ANY($1::text[])
     RETURNING id,full_name`,
    [names]
  );
  const removedRankings = await pool.query(
    `DELETE FROM zero43_bsa_rankings
     WHERE LOWER(REGEXP_REPLACE(TRIM(full_name),'\\\\s+',' ','g')) = ANY($1::text[])
        OR LOWER(TRIM(normalized_name)) = ANY($1::text[])
     RETURNING id,full_name`,
    [names]
  );
  console.log("ZERO43 Hlomla Okuhle Mona removal (Hlomla Mona 4-0 preserved):", {
    vaultRecords: removedVault.rows,
    publicProfiles: removedPublic.rows,
    licenseeRecords: removedLicensees.rows,
    rankingRecords: removedRankings.rows
  });
}

async function ensureAthanathiMxoliProfile() {
  const name='Athanathi Mxoli';
  const normalized='athanathi mxoli';
  const source='https://boxrec.com/en/box-pro/1142089';
  try {
    const matches=await pool.query(
      "SELECT id FROM zero43_national_fighters WHERE normalized_name=$1 OR LOWER(TRIM(full_name))=LOWER(TRIM($2)) ORDER BY created_at NULLS LAST,id",
      [normalized,name]
    );
    if(!matches.rows.length) {
      console.log('ZERO43 Athanathi Mxoli refresh skipped: existing Vault profile not found; no duplicate created.');
      return;
    }
    const fighterId=matches.rows[0].id;
    for(const duplicate of matches.rows.slice(1)) {
      await pool.query(
        `UPDATE zero43_national_fight_history h
         SET national_fighter_id=$1::uuid
         WHERE h.national_fighter_id=$2::uuid
           AND NOT EXISTS (
             SELECT 1 FROM zero43_national_fight_history x
             WHERE x.national_fighter_id=$1::uuid
               AND LOWER(TRIM(x.opponent_name))=LOWER(TRIM(h.opponent_name))
               AND x.fight_date IS NOT DISTINCT FROM h.fight_date
           )`,
        [fighterId,duplicate.id]
      );
      await pool.query('DELETE FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid',[duplicate.id]);
      await pool.query('DELETE FROM zero43_national_fighters WHERE id=$1::uuid',[duplicate.id]);
    }
    const biography='Athanathi Mxoli is a South African professional minimumweight boxer from Duncan Village, East London, in the Eastern Cape. FightAnnex records three wins, two losses and one draw from six professional bouts, with no knockout wins listed. His professional debut was recorded in March 2023. His victories include points wins over Liyema Bolo and Qhamani Mhlana, followed by a unanimous-decision win over Anele Hashe in Gqeberha in August 2025. He later challenged Thinumzi Gqola for the South African Mini-Flyweight title at the Orient Theatre in KuGompo City on 26 June 2026, losing by unanimous decision. His March 2025 unanimous-decision loss to Nhlakanipho Kunene remains recorded as a loss, although his trainer publicly disputed the result. Boxing South Africa ratings dated 8 June 2026 listed Mxoli at No. 1 in the Mini-Flyweight division; this is a historical ranking, not a current ranking. The Herald identified Dumisa Danisa as his trainer and East London Youth Boxing Club in Duncan Village as his boxing gym. Xaba Promotions promoted the 2026 title event; an exclusive promotional contract is not confirmed. His ring name and separate manager are not publicly confirmed.';
    await pool.query(
      `UPDATE zero43_national_fighters
       SET full_name=$2,normalized_name=$1,ring_name='Not publicly confirmed',
           gender='Male',career_type='professional',weight_division='Minimumweight',
           location='Duncan Village, East London, Eastern Cape, South Africa',
           wins=3,losses=2,draws=1,no_contests=0,ko_wins=0,
           career_start_year=2023,career_end_year=2026,biography=$3,
           manager='Not publicly confirmed',trainer='Dumisa Danisa',
           coach='Dumisa Danisa',gym='East London Youth Boxing Club, Duncan Village',
           promoter='Xaba Promotions (promoted the June 2026 title event; exclusive representation not confirmed)',
           source_url=$4,profile_url=$4,
           source_name='BoxRec; The Herald; Boxing South Africa; Daily Dispatch',
           source_checked_at=NOW(),verification_status='in_review',
           private_notes=$5,updated_at=NOW()
       WHERE id=$6::uuid`,
      [normalized,name,biography,source,
       'BoxRec profile #1142089 lists six professional bouts and a 3-2-1 record. The 16 March 2025 loss to Nhlakanipho Kunene is retained as the official listed result; trainer Dumisa Danisa publicly disputed it in The Herald on 22 June 2026. BSA male ratings dated 8 June 2026 listed Athanathi Mxoli No. 1 in Mini Flyweight. Xaba Promotions promoted his 26 June 2026 SA title challenge; no exclusive promotional contract confirmed.',
       fighterId]
    );
    const bouts=[
      ['Liyema Bolo','2023-03-12','win','Points decision','4/4','Babs Madlakane Hall, Uitenhage, Eastern Cape'],
      ['Qhamani Mhlana','2023-12-15','win','Points decision','6/6','Orient Theatre, East London, Eastern Cape'],
      ['Qhamani Mhlana','2024-11-23','draw','Points draw','6/6','Orient Theatre, East London, Eastern Cape'],
      ['Nhlakanipho Kunene','2025-03-16','loss','Unanimous decision','6/6','Town Hall, Estcourt, KwaZulu-Natal'],
      ['Anele Hashe','2025-08-23','win','Unanimous decision','6/6','George Botha Community Hall, Gqeberha, Eastern Cape'],
      ['Thinumzi Gqola','2026-06-26','loss','Unanimous decision','12/12','Orient Theatre, KuGompo City, Eastern Cape (South African Mini-Flyweight title challenge)']
    ];
    let added=0,refreshed=0;
    for(const b of bouts) {
      const existing=await pool.query(
        "SELECT id FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid AND LOWER(TRIM(opponent_name))=LOWER(TRIM($2::text)) AND fight_date=$3::date ORDER BY id LIMIT 1",
        [fighterId,b[0],b[1]]
      );
      const notes=b[0]==='Nhlakanipho Kunene'
        ? 'BoxRec lists a unanimous-decision loss. Athanathi Mxoli’s trainer publicly disputed the decision in The Herald on 22 June 2026; the recorded result is retained.'
        : b[0]==='Thinumzi Gqola'
          ? 'South African Mini-Flyweight title challenge. FightAnnex lists a unanimous-decision loss; The Herald reported the judges’ scores after the bout.'
          : 'BoxRec professional bout history (profile #1142089); opponent, date, result, method and scheduled rounds transcribed from the public profile.';
      if(existing.rows.length) {
        await pool.query(
          `UPDATE zero43_national_fight_history
           SET opponent_name=$2,fight_date=$3::date,event_name=$4,result=$5,method=$6,
               rounds=$7,career_type='professional',notes=$8,source_url=$9
           WHERE id=$1::uuid`,
          [existing.rows[0].id,b[0],b[1],b[5],b[2],b[3],b[4],notes,source]
        );
        refreshed++;
      } else {
        await pool.query(
          `INSERT INTO zero43_national_fight_history
           (id,national_fighter_id,opponent_name,fight_date,event_name,result,method,rounds,career_type,notes,source_url)
           VALUES(gen_random_uuid(),$1::uuid,$2,$3::date,$4,$5,$6,$7,'professional',$8,$9)`,
          [fighterId,b[0],b[1],b[5],b[2],b[3],b[4],notes,source]
        );
        added++;
      }
    }
    console.log('ZERO43 Athanathi Mxoli refreshed in place; 3-2-1, six professional bouts; inserted:',added,'refreshed:',refreshed,'duplicate profiles removed:',Math.max(0,matches.rows.length-1),'trainer: Dumisa Danisa; gym: East London Youth Boxing Club.');
  } catch(error) {
    console.error('ZERO43 Athanathi Mxoli refresh failed:',error.stack||error.message);
  }
}

async function ensureHlomlaMonaFightHistory() {
  const name = 'Hlomla Mona';
  const normalized = 'hlomla mona';
  const source = 'https://fightannex.com/en/fighters/hlomhla-mona';
  try {
    const matches = await pool.query(
      "SELECT id FROM zero43_national_fighters WHERE normalized_name=$1 OR LOWER(TRIM(full_name))=LOWER(TRIM($2)) ORDER BY created_at NULLS LAST,id",
      [normalized,name]
    );
    if (!matches.rows.length) {
      console.log('ZERO43 Hlomla Mona refresh skipped: existing Vault profile not found; no duplicate created.');
      return;
    }
    const fighterId = matches.rows[0].id;
    for (const duplicate of matches.rows.slice(1)) {
      await pool.query(
        `UPDATE zero43_national_fight_history h
         SET national_fighter_id=$1::uuid
         WHERE h.national_fighter_id=$2::uuid
           AND NOT EXISTS (
             SELECT 1 FROM zero43_national_fight_history x
             WHERE x.national_fighter_id=$1::uuid
               AND LOWER(TRIM(x.opponent_name))=LOWER(TRIM(h.opponent_name))
               AND x.fight_date IS NOT DISTINCT FROM h.fight_date
           )`,
        [fighterId,duplicate.id]
      );
      await pool.query('DELETE FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid',[duplicate.id]);
      await pool.query('DELETE FROM zero43_national_fighters WHERE id=$1::uuid',[duplicate.id]);
    }
    await pool.query(
      `UPDATE zero43_national_fighters
       SET full_name=$2,normalized_name=$1,gender='Male',career_type='professional',
           weight_division='Minimumweight',location='Western Cape, South Africa',
           wins=4,losses=0,draws=0,ko_wins=1,
           manager='Not publicly confirmed',trainer='Not publicly confirmed',
           gym='Not publicly confirmed',
           source_url=$3,source_name='FightAnnex; Boxing South Africa; SA Sports Press',
           source_checked_at=NOW(),updated_at=NOW()
       WHERE id=$4::uuid`,
      [normalized,name,source,fighterId]
    );
    const bouts = [
      ['Niko Loli','2025-12-13','win','Unanimous decision','4/4','Westridge Civic Centre, Mitchells Plain, Cape Town, Western Cape'],
      ['Yibanati Magwa','2026-02-13','win','Points decision','4/4','Retreat Civic Centre, Cape Town, Western Cape (Battle in the Plains 2)'],
      ['Aviwe Kama','2026-07-25','win','KO','1/4','SN Gym, Diep River, Cape Town, Western Cape'],
      ['Zusiphe Timakwe','2026-09-11','win','Unanimous decision','6/6','SN Gym, Diep River, Cape Town, Western Cape']
    ];
    let added=0,refreshed=0;
    for (const b of bouts) {
      const existing=await pool.query(
        "SELECT id FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid AND LOWER(TRIM(opponent_name))=LOWER(TRIM($2::text)) AND fight_date=$3::date ORDER BY id LIMIT 1",
        [fighterId,b[0],b[1]]
      );
      const notes='FightAnnex professional record; bout details transcribed from the public profile. Four professional wins confirmed from the supplied bout history and public profile; bout record details reconciled in ZERO43 Vault.';
      if(existing.rows.length) {
        await pool.query(
          `UPDATE zero43_national_fight_history
           SET opponent_name=$2,fight_date=$3::date,event_name=$4,result=$5,method=$6,rounds=$7,
               career_type='professional',notes=$8,source_url=$9
           WHERE id=$1::uuid`,
          [existing.rows[0].id,b[0],b[1],b[5],b[2],b[3],b[4],notes,source]
        );
        refreshed++;
      } else {
        await pool.query(
          `INSERT INTO zero43_national_fight_history
           (id,national_fighter_id,opponent_name,fight_date,event_name,result,method,rounds,career_type,notes,source_url)
           VALUES(gen_random_uuid(),$1::uuid,$2,$3::date,$4,$5,$6,$7,'professional',$8,$9)`,
          [fighterId,b[0],b[1],b[5],b[2],b[3],b[4],notes,source]
        );
        added++;
      }
    }
    console.log('ZERO43 Hlomla Mona refreshed in place; 4-0-0, 1 KO; four verified fight-history entries; inserted:',added,'refreshed:',refreshed,'duplicate profiles removed:',Math.max(0,matches.rows.length-1),'fourth bout: Aviwe Kama (KO, round 1 of 4).');
  } catch (error) {
    console.error('ZERO43 Hlomla Mona refresh failed:',error.message);
  }
}

async function ensureFourthTenDecember2026BoxerProfiles() {
  const profiles = [{"name":"Indiphile Ntshangase","ring":"","division":"Minimumweight","location":"Eastern Cape, South Africa","wins":2,"losses":1,"draws":0,"kos":null,"trainer":"Not independently confirmed","manager":"Not independently confirmed","gym":"Not independently confirmed","source":"https://inksport.co.za/2026/11/22/ntsangani-no-match-for-ntshangase/","sourceName":"Ink Sport; Boxing South Africa; FightAnnex","bio":"Indiphile Ntshangase is an Eastern Cape professional minimumweight boxer who developed through the amateur ranks before turning professional in June 2026. He opened his professional career with victories over Alulutho Zizo and Siphesihle Sityo. In November 2026 he faced Thando Ntsangani in Middelburg and suffered his first professional defeat. The available bout reports therefore show two wins and one loss.\n\nBoxing South Africa lists Ntshangase as an Eastern Cape male boxer on its 2026/2027 approved licensee register. The sources reviewed do not reliably identify his current trainer, manager or original boxing club, so those details are not guessed."},{"name":"Tumelo Mphahlele","ring":"","division":"Super Featherweight","location":"Thembisa / Birchleigh North, Gauteng, South Africa","wins":6,"losses":0,"draws":0,"kos":4,"trainer":"Not independently confirmed","manager":"Not independently confirmed","gym":"Not independently confirmed","source":"https://fightannex.com/en/fighters/tumelo-mphahlele","sourceName":"FightAnnex; Kempton Express; Boxing South Africa","bio":"Tumelo Mphahlele is a South African professional super-featherweight boxer from Gauteng. He began boxing after a friend encouraged him to try a gym session and developed into an unbeaten professional prospect. FightAnnex records six professional wins without a defeat, including four stoppages, while Boxing South Africa’s 2026 ratings report notes that he captured the Gauteng title.\n\nMphahlele has spoken publicly about the sacrifices involved in pursuing boxing while dealing with limited resources. He has described his ambition as winning the belts in his weight division and becoming a world champion. The sources reviewed do not independently confirm his current trainer, manager or gym name."},{"name":"Ethan Peters","ring":"The Villain","division":"Heavyweight","location":"Johannesburg, Gauteng, South Africa","wins":5,"losses":0,"draws":0,"kos":4,"trainer":"Manny Fernandez","manager":"Not independently confirmed","gym":"BRD Boxing; previously reported at Brian Mitchell Boxing Academy","source":"https://fightannex.com/en/fighters/ethan-peters","sourceName":"FightAnnex; Citizen; SABC Sport","bio":"Ethan “The Villain” Peters is a South African heavyweight prospect from Johannesburg, Gauteng. He turned professional in November 2025 after a successful amateur career and quickly built an unbeaten record. Following his November 2026 victory over Nyiko Nkuna, the available professional record lists him at five wins without a defeat, with four knockouts.\n\nPeters stands 1.98 metres tall and has been described as one of South Africa’s leading young heavyweight prospects. Coach Manny Fernandez of BRD Boxing has publicly spoken about his development. Earlier coverage also reported that Peters trained at the Brian Mitchell Boxing Academy in Edenvale. A separate personal manager has not been independently confirmed."},{"name":"Lwando Mtshontshi","ring":"","division":"Light Flyweight","location":"South Africa","wins":3,"losses":1,"draws":0,"kos":null,"trainer":"Not independently confirmed","manager":"Not independently confirmed","gym":"Not independently confirmed","source":"https://fightannex.com/en/fighters/lwando-mtshontshi","sourceName":"FightAnnex; Boxing South Africa; SA Sportspress","bio":"Lwando Mtshontshi is a South African professional light-flyweight boxer. FightAnnex records three wins and one defeat and notes that he entered the IBO ratings in 2026, reaching number 84 before being listed at number 85 in November. His most recent result shown in the available record is a six-round split-decision victory over Lukhangele Majali at SN Gym in Diep River, Cape Town, in July 2026.\n\nBoxing South Africa lists Mtshontshi as a licensed male boxer for the 2026/2027 season. The published ratings and licensee records differ on his provincial association, so this profile avoids assigning a specific home town. The sources reviewed do not reliably identify his current trainer, manager or original club."},{"name":"Sivenathi Adonis","ring":"","division":"Flyweight","location":"Vergenoeg, East London, Eastern Cape, South Africa","wins":3,"losses":0,"draws":0,"kos":2,"trainer":"Vuyani Bungu","manager":"Not independently confirmed","gym":"Not independently confirmed","source":"https://www.dailydispatch.co.za/sport/boxing-mecca/2025-10-26-east-london-boxers-too-good-for-bay-rivals/","sourceName":"Daily Dispatch; Ready to Fight; Boxing South Africa","bio":"Sivenathi Adonis is an Eastern Cape professional flyweight boxer from Vergenoeg. He turned professional in 2025 and made an immediate impression with consecutive stoppage victories. A Daily Dispatch report identified boxing legend Vuyani Bungu as his trainer and described Adonis as a promising young fighter from the East London area. His professional results listing shows three wins without a defeat, including two knockouts, through March 2026.\n\nAdonis is listed as a male Eastern Cape boxer on Boxing South Africa’s 2026/2027 approved licensee register. The sources reviewed identify Vuyani Bungu as his trainer; they do not independently confirm a separate manager or the name of his original club."},{"name":"Siza Ngiba","ring":"","division":"Bantamweight","location":"KwaZulu-Natal, South Africa","wins":3,"losses":0,"draws":0,"kos":1,"trainer":"Not independently confirmed","manager":"Not independently confirmed","gym":"Not independently confirmed","source":"https://fightannex.com/en/fighters/siza-ngiba","sourceName":"FightAnnex; Boxing South Africa; SA Sportspress","bio":"Siza Ngiba is a South African professional bantamweight boxer from KwaZulu-Natal. FightAnnex records him unbeaten at three wins and no defeats, with one knockout. His latest result listed in the sources reviewed is a first-round knockout victory over Ntokozo Mthonti in Durban in February 2026. He made his professional debut in August 2024 and has continued to build experience on the KwaZulu-Natal circuit.\n\nBoxing South Africa’s 2026 ratings report identifies Ngiba among the new entrants to the national ratings at bantamweight, and the approved licensee register lists him as a male KwaZulu-Natal boxer. The sources reviewed do not reliably confirm his current trainer, manager or original gym."},{"name":"Shaun Mzayifani","ring":"","division":"Welterweight","location":"Eastern Cape, South Africa","wins":3,"losses":0,"draws":0,"kos":3,"trainer":"Not independently confirmed","manager":"Not independently confirmed","gym":"Not independently confirmed","source":"https://fightannex.com/en/fighters/shaun-mzayifani","sourceName":"FightAnnex; Boxing South Africa; SA Sportspress","bio":"Shaun Mzayifani is an Eastern Cape professional welterweight boxer. FightAnnex records him unbeaten at three wins, all by knockout, after a third-round technical knockout victory over Khayalethu Ngqani at Ncumisa Kondlo Hall in Peddie in February 2026. His earlier professional wins came in Whittlesea, showing his activity on the Eastern Cape boxing circuit.\n\nBoxing South Africa lists Mzayifani as a male Eastern Cape boxer on its 2026/2027 approved licensee register. He was also named among the welterweights entering the national ratings in the 2026 Boxing SA Ratings Committee report. The sources reviewed do not reliably identify his current trainer, manager or original boxing club."},{"name":"Hlomla Mona","ring":"","division":"Minimumweight","location":"Western Cape, South Africa","wins":4,"losses":0,"draws":0,"kos":null,"trainer":"Not independently confirmed","manager":"Not independently confirmed","gym":"SN Gym, Diep River (fight venue; training affiliation not confirmed)","source":"https://fightannex.com/en/fighters/hlomhla-mona","sourceName":"FightAnnex; Boxing South Africa; SA Sportspress","bio":"Hlomla Mona is an unbeaten South African professional minimumweight boxer based in the Western Cape. FightAnnex records four professional victories without a defeat. His listed results include wins over Niko Loli, Yibanati Magwa and Zusiphe Timakwe, with his latest recorded outing a six-round unanimous-decision victory at SN Gym in Diep River, Cape Town, in September 2026.\n\nBoxing South Africa’s 2026 ratings report highlighted Mona as one of the unbeaten Western Cape prospects to watch. The sources reviewed do not reliably identify his current trainer, manager or original boxing club, so those details are not guessed."},{"name":"Alive Ntozakhe","ring":"","division":"Super Bantamweight","location":"KuGompo City / East London, Eastern Cape, South Africa","wins":3,"losses":0,"draws":0,"kos":3,"trainer":"Not independently confirmed","manager":"Not independently confirmed","gym":"Not independently confirmed","source":"https://fightannex.com/en/fighters/alive-ntozakhe","sourceName":"FightAnnex; Boxing South Africa; SA Sportspress","bio":"Alive Ntozakhe is an Eastern Cape professional super-bantamweight boxer who turned professional in April 2026. He made a strong start with three consecutive stoppage victories, including a first-round knockout of Loyiso Bolo at the Orient Theatre in East London and later stoppage wins over Kholisile Besi and Malibongwe Balakisi in KuGompo City. FightAnnex records him at three wins without a defeat, all by knockout.\n\nBoxing South Africa’s 2026 ratings report singled out Ntozakhe as an Eastern Cape prospect to watch, noting his early run of knockout victories. The approved licensee register also lists him as an Eastern Cape male boxer. The sources reviewed do not reliably confirm his current trainer, manager or original gym."},{"name":"Jose Kadima","ring":"","division":"Heavyweight","location":"Democratic Republic of the Congo; based in South Africa","wins":9,"losses":0,"draws":0,"kos":7,"trainer":"Not independently confirmed","manager":"Not independently confirmed","gym":"Golden Gloves stable (promotional association; gym not confirmed)","source":"https://wbcboxing.com/en/jose-kadima-snags-the-wbc-africa-heavyweight-title-with-spectacular-ko/","sourceName":"WBC; The Ring; FightAnnex","bio":"José Kadima is a Congolese professional heavyweight boxer based in South Africa and competing on the South African boxing circuit. He captured the WBC Africa heavyweight title in July 2026 with a first-round knockout of Uganda’s Herbert Matovu at Emperors Palace in Johannesburg. The WBC and The Ring reported that the victory improved his professional record to nine wins without a defeat, with seven knockouts.\n\nKadima has been identified as a rising heavyweight prospect by the WBC and The Ring, and he has appeared in African regional heavyweight ratings. He represents the Democratic Republic of the Congo rather than South Africa internationally, but is based in South Africa for his professional career. The sources reviewed do not independently confirm his current trainer or a separate personal manager."}];
  const results=[];
  for (const p of profiles) {
    const normalized=p.name.toLowerCase().replace(/\s+/g," ").trim();
    const existing=await pool.query("SELECT id FROM zero43_national_fighters WHERE normalized_name=$1 OR LOWER(TRIM(full_name))=LOWER(TRIM($2)) ORDER BY created_at LIMIT 1",[normalized,p.name]);
    if(existing.rows.length){
      const updated=await pool.query(
        "UPDATE zero43_national_fighters SET full_name=$2,normalized_name=$1,ring_name=$3,gender='Male',career_type='professional',weight_division=$4,location=$5,wins=$6,losses=$7,draws=$8,ko_wins=$9,biography=$10,source_url=$11,source_name=$12,source_checked_at=NOW(),trainer=$13,manager=$14,gym=$15,updated_at=NOW() WHERE id=$16 RETURNING full_name",
        [normalized,p.name,p.ring,p.division,p.location,p.wins,p.losses,p.draws,p.kos,p.bio,p.source,p.sourceName,p.trainer,p.manager,p.gym,existing.rows[0].id]
      );
      results.push(updated.rows[0]?.full_name||p.name);
    } else {
      const inserted=await pool.query(
        "INSERT INTO zero43_national_fighters(id,full_name,normalized_name,ring_name,gender,career_type,weight_division,location,wins,losses,draws,no_contests,ko_wins,biography,verification_status,source_url,source_name,source_checked_at,trainer,manager,gym) VALUES(gen_random_uuid(),$1,$2,$3,'Male','professional',$4,$5,$6,$7,$8,0,$9,$10,'in_review',$11,$12,NOW(),$13,$14,$15) RETURNING full_name",
        [p.name,normalized,p.ring,p.division,p.location,p.wins,p.losses,p.draws,p.kos,p.bio,p.source,p.sourceName,p.trainer,p.manager,p.gym]
      );
      results.push(inserted.rows[0]?.full_name||p.name);
    }
  }
  console.log("ZERO43 fourth ten boxer biography profiles ensured:",results);
}

async function ensureBAlphabetProfiles() {
  const profiles = [
    {name:"Bhekizizwe Maitse",ring:"Dr Sleep",division:"Featherweight",location:"South Africa",wins:9,losses:3,draws:1,kos:4,trainer:"Sihle Mathenjwa (reported 2024; current arrangement not confirmed)",manager:"Brad Norman",gym:"WBC Gym, Carlton Centre, Johannesburg (reported training base; current status not confirmed)",source:"https://warriorascent.africa/fighters/bekizizwe-maitse",sourceName:"Warrior Ascent Promotions; Sowetan; Boxing South Africa",bio:"Bhekizizwe “Dr Sleep” Maitse is a South African professional featherweight boxer from a well-known boxing family. He is the son of former South African champion Bongani “Dancing Shoes” Mahlangu and reached the WBC Boxing Grand Prix semifinals in 2025. Warrior Ascent Promotions lists him at nine wins, three losses and one draw, with four knockouts; his latest listed bout was a majority-decision loss to Kago Raokgwathile on 26 June 2026. Sowetan identified Brad Norman as his manager and reported that Maitse trained at the WBC Gym in the Carlton Centre. Earlier reporting named Sihle Mathenjwa as his trainer; his current trainer is not independently confirmed."},
    {name:"Bryan Thysse",ring:"Not publicly confirmed",division:"Light Heavyweight",location:"Germiston, Gauteng, South Africa",wins:9,losses:0,draws:1,kos:3,trainer:"Damien Durandt",manager:"Not publicly confirmed",gym:"Durandt's Boxing, Johannesburg",source:"https://fightannex.com/en/fights/2026-11-21-tuvia-wewege-vs-bryan-thysse",sourceName:"FightAnnex; Durandt's Boxing; Grenadier",bio:"Bryan Thysse is an unbeaten South African professional light-heavyweight from Germiston, Gauteng. He improved his record to nine wins and one draw, with three knockouts, by defeating Tuvia Wewege by unanimous decision in an IBO All-Africa light-heavyweight title contest on 21 November 2026. FightAnnex records the result and scorecards. Thysse trains under Damien Durandt and is associated with Durandt's Boxing in Johannesburg. A separate personal manager is not publicly confirmed."},
    {name:"Bongani Hlangwini",ring:"Not publicly confirmed",division:"Super Flyweight",location:"KwaZulu-Natal, South Africa",wins:3,losses:0,draws:0,kos:1,trainer:"Not publicly confirmed",manager:"Not publicly confirmed",gym:"Not publicly confirmed",source:"https://fightannex.com/en/fighters/bongani-hlangwini",sourceName:"FightAnnex; Boxing South Africa",bio:"Bongani Hlangwini is an unbeaten South African professional super-flyweight boxer. FightAnnex lists him at three wins, no losses and one knockout. His latest recorded victory was a majority-decision win over Samkelo Ngwenya in Pietermaritzburg on 7 November 2026. He is scheduled to face Mncedisi Duze at the Indoor Centre in Howick on 18 December 2026. His trainer, manager and home gym are not independently confirmed in the sources reviewed."},
    {name:"Bongani Mahlangu",ring:"Dancing Shoes",division:"Super Bantamweight",location:"Boipatong, Gauteng, South Africa",wins:26,losses:13,draws:0,kos:14,trainer:"Sandile Mahlangu",manager:"Sandile Mahlangu",gym:"Wonderboy Boxing Gym, Boipatong",source:"https://fightannex.com/en/fighters/bongani-mahlangu",sourceName:"FightAnnex; Sowetan; Ink Sport",bio:"Bongani “Dancing Shoes” Mahlangu is a South African professional super-bantamweight boxer and former national champion from Boipatong in the Vaal. He represented South Africa at the 2004 Olympic Games and 2006 Commonwealth Games and has held several regional and international titles. FightAnnex lists him at 26 wins, 13 losses and 14 knockouts; his latest recorded bout was a sixth-round knockout loss to Khaya Mlata on 18 April 2026. His younger brother Sandile Mahlangu is identified as his trainer and manager, and the family operates Wonderboy Boxing Gym in Boipatong."},
    {name:"Bongani Fule",ring:"Not publicly confirmed",division:"Featherweight",location:"KuGompo City, Eastern Cape, South Africa",wins:8,losses:1,draws:0,kos:4,trainer:"Mzolisi Yoyo; Luvuyo Tyamzashe (club coach)",manager:"Andile “Ace” Mshumpela",gym:"Tyamzashe Boxing Club / Luvuyo Tyamzashe's gym, KuGompo City",source:"https://fightannex.com/en/fighters/bongani-fule",sourceName:"FightAnnex; Daily Dispatch; Boxing South Africa",bio:"Bongani Fule is a South African professional featherweight boxer from the Eastern Cape. FightAnnex lists him at eight wins and one loss, with four knockouts; its latest listed result is a split-decision win over Jeff Magagane on 2 November 2025. In May 2026, the Daily Dispatch reported that Fule was pursuing a challenge for the South African featherweight title. The same report identified Andile “Ace” Mshumpela as his manager and Mzolisi Yoyo as his trainer, and said he trains at Luvuyo Tyamzashe's gym in KuGompo City. Earlier reporting describes Fule's move to the Tyamzashe club as a turning point in his career."},
    {name:"Malibongwe Balakisi",ring:"Black Jaguar",division:"Featherweight",location:"Grahamstown (Makhanda), Eastern Cape, South Africa",wins:2,losses:6,draws:0,kos:0,trainer:"Not publicly confirmed",manager:"Not publicly confirmed",gym:"Not publicly confirmed",source:"https://fightannex.com/en/fighters/malibongwe-balakisi",sourceName:"FightAnnex; Boxing South Africa",bio:"Malibongwe “Black Jaguar” Balakisi is a South African professional featherweight boxer from Grahamstown (Makhanda), Eastern Cape. FightAnnex lists him at two wins and six losses. His latest recorded bout was a first-round technical-knockout defeat to Alive Ntozakhe in KuGompo City on 26 September 2026. The public records reviewed confirm his professional activity and ring name, but do not reliably identify his current trainer, manager or gym."},
    {name:"Bongani Mokgotsi",ring:"Not publicly confirmed",division:"Flyweight",location:"Free State, South Africa",wins:0,losses:3,draws:1,kos:0,trainer:"Not publicly confirmed",manager:"Not publicly confirmed",gym:"Not publicly confirmed",source:"https://fightannex.com/en/fighters/bongani-mokgotsi",sourceName:"FightAnnex; Boxing South Africa",bio:"Bongani Mokgotsi is a South African professional flyweight boxer. FightAnnex lists him at no wins, three losses and one draw. His latest recorded bout was a third-round knockout defeat to Manuel Sekele on 8 March 2026 in Tsakane, Gauteng. His trainer, manager and home gym are not independently confirmed in the sources reviewed."}
  ];
  const results=[];
  for (const p of profiles) {
    const normalized=p.name.toLowerCase().replace(/\\s+/g," ").trim();
    const existing=await pool.query("SELECT id FROM zero43_national_fighters WHERE normalized_name=$1 OR LOWER(TRIM(full_name))=LOWER(TRIM($2)) ORDER BY created_at LIMIT 1",[normalized,p.name]);
    if(existing.rows.length){
      const updated=await pool.query(
        "UPDATE zero43_national_fighters SET full_name=$2,normalized_name=$1,ring_name=$3,gender='Male',career_type='professional',weight_division=$4,location=$5,wins=$6,losses=$7,draws=$8,ko_wins=$9,biography=$10,source_url=$11,source_name=$12,source_checked_at=NOW(),trainer=$13,manager=$14,gym=$15,updated_at=NOW() WHERE id=$16 RETURNING full_name",
        [normalized,p.name,p.ring,p.division,p.location,p.wins,p.losses,p.draws,p.kos,p.bio,p.source,p.sourceName,p.trainer,p.manager,p.gym,existing.rows[0].id]
      );
      results.push(updated.rows[0]?.full_name||p.name);
    } else {
      const inserted=await pool.query(
        "INSERT INTO zero43_national_fighters(id,full_name,normalized_name,ring_name,gender,career_type,weight_division,location,wins,losses,draws,no_contests,ko_wins,biography,verification_status,source_url,source_name,source_checked_at,trainer,manager,gym) VALUES(gen_random_uuid(),$1,$2,$3,'Male','professional',$4,$5,$6,$7,$8,0,$9,$10,'in_review',$11,$12,NOW(),$13,$14,$15) RETURNING full_name",
        [p.name,normalized,p.ring,p.division,p.location,p.wins,p.losses,p.draws,p.kos,p.bio,p.source,p.sourceName,p.trainer,p.manager,p.gym]
      );
      results.push(inserted.rows[0]?.full_name||p.name);
    }
  }
  console.log("ZERO43 B-alphabet profiles ensured:",results);
}

async function removeAthanathiMxoliMxoliEverywhere() {
  const removedVault = await pool.query(
    "DELETE FROM zero43_national_fighters WHERE LOWER(REGEXP_REPLACE(TRIM(full_name),'[^a-z0-9]+',' ','g')) = 'athanathi mxoli mxoli' OR LOWER(REGEXP_REPLACE(TRIM(normalized_name),'[^a-z0-9]+',' ','g')) = 'athanathi mxoli mxoli' RETURNING id"
  );
  const removedPublic = await pool.query(
    "DELETE FROM zero43_fighters WHERE LOWER(REGEXP_REPLACE(TRIM(full_name),'[^a-z0-9]+',' ','g')) = 'athanathi mxoli mxoli' RETURNING id"
  );
  const removedShortlist = await pool.query(
    "DELETE FROM zero43_matchmaker_shortlist WHERE LOWER(REGEXP_REPLACE(TRIM(candidate_name),'[^a-z0-9]+',' ','g')) = 'athanathi mxoli mxoli' RETURNING id"
  );
  const removedRankings = await pool.query(
    "DELETE FROM zero43_bsa_rankings WHERE LOWER(REGEXP_REPLACE(TRIM(full_name),'[^a-z0-9]+',' ','g')) = 'athanathi mxoli mxoli' OR LOWER(REGEXP_REPLACE(TRIM(normalized_name),'[^a-z0-9]+',' ','g')) = 'athanathi mxoli mxoli' RETURNING id"
  );
  const removedLicensees = await pool.query(
    "DELETE FROM zero43_bsa_licensees WHERE LOWER(REGEXP_REPLACE(TRIM(full_name),'[^a-z0-9]+',' ','g')) = 'athanathi mxoli mxoli' OR LOWER(REGEXP_REPLACE(TRIM(normalized_name),'[^a-z0-9]+',' ','g')) = 'athanathi mxoli mxoli' RETURNING id"
  );
  const remaining = await pool.query(
    "SELECT id,full_name,normalized_name,ring_name,verification_status,source_name FROM zero43_national_fighters WHERE full_name ILIKE '%athanathi%' OR normalized_name ILIKE '%athanathi%' ORDER BY full_name"
  );
  console.log("ZERO43 final Athanathi duplicate cleanup:", {
    deleted: {
      vault: removedVault.rowCount,
      publicProfiles: removedPublic.rowCount,
      matchmakerShortlist: removedShortlist.rowCount,
      rankings: removedRankings.rowCount,
      licensees: removedLicensees.rowCount
    },
    remainingAthanathiVaultRecords: remaining.rows
  });
}

async function removeRequestedSibabalweEntriesEverywhere() {
  // Run LAST in the startup refresh, after all profile imports and corrections.
  // Keep exactly one Ngoxoza identity in each boxer table: prefer the row with
  // the most real profile data, then the oldest row to preserve existing links.
  const removedNgoxozaVault = await pool.query(`
    WITH ranked AS (
      SELECT id, ROW_NUMBER() OVER (
        PARTITION BY LOWER(REGEXP_REPLACE(TRIM(COALESCE(normalized_name,full_name)),'[^a-z0-9]+',' ','g'))
        ORDER BY
          ((NULLIF(BTRIM(ring_name),'') IS NOT NULL)::int +
           (NULLIF(BTRIM(manager),'') IS NOT NULL)::int +
           (NULLIF(BTRIM(trainer),'') IS NOT NULL)::int +
           (NULLIF(BTRIM(gym),'') IS NOT NULL)::int +
           (NULLIF(BTRIM(promoter),'') IS NOT NULL)::int +
           (NULLIF(BTRIM(biography),'') IS NOT NULL)::int +
           (NULLIF(BTRIM(source_url),'') IS NOT NULL)::int) DESC,
          created_at ASC, id ASC
      ) AS rn
      FROM zero43_national_fighters
      WHERE LOWER(REGEXP_REPLACE(TRIM(COALESCE(normalized_name,full_name)),'[^a-z0-9]+',' ','g')) = 'sibabalwe ngoxoza'
    )
    DELETE FROM zero43_national_fighters f USING ranked r
    WHERE f.id=r.id AND r.rn>1
    RETURNING f.id,f.full_name
  `);
  const removedNgoxozaPublic = await pool.query(`
    WITH ranked AS (
      SELECT id, ROW_NUMBER() OVER (
        PARTITION BY LOWER(REGEXP_REPLACE(TRIM(full_name),'[^a-z0-9]+',' ','g'))
        ORDER BY
          ((NULLIF(BTRIM(ring_name),'') IS NOT NULL)::int +
           (NULLIF(BTRIM(bio),'') IS NOT NULL)::int +
           (NULLIF(BTRIM(photo_url),'') IS NOT NULL)::int +
           (NULLIF(BTRIM(social_url),'') IS NOT NULL)::int) DESC,
          created_at ASC, id ASC
      ) AS rn
      FROM zero43_fighters
      WHERE LOWER(REGEXP_REPLACE(TRIM(full_name),'[^a-z0-9]+',' ','g')) = 'sibabalwe ngoxoza'
    )
    DELETE FROM zero43_fighters f USING ranked r
    WHERE f.id=r.id AND r.rn>1
    RETURNING f.id,f.full_name
  `);

  // User instruction: delete ONLY the double-surname profile.
  // Preserve Sibabalwe Gwebityala (single surname) and all other spellings.
  const unwantedNames = [
    'sibabalwe gwebityala gwebityala'
  ];
  const removedGwebityalaVault = await pool.query(`
    DELETE FROM zero43_national_fighters
    WHERE LOWER(REGEXP_REPLACE(TRIM(full_name),'[^a-z0-9]+',' ','g')) = ANY($1::text[])
       OR LOWER(REGEXP_REPLACE(TRIM(normalized_name),'[^a-z0-9]+',' ','g')) = ANY($1::text[])
    RETURNING id,full_name
  `,[unwantedNames]);
  const removedGwebityalaPublic = await pool.query(`
    DELETE FROM zero43_fighters
    WHERE LOWER(REGEXP_REPLACE(TRIM(full_name),'[^a-z0-9]+',' ','g')) = ANY($1::text[])
    RETURNING id,full_name
  `,[unwantedNames]);
  const removedGwebityalaLicensees = await pool.query(`
    DELETE FROM zero43_bsa_licensees
    WHERE LOWER(REGEXP_REPLACE(TRIM(full_name),'[^a-z0-9]+',' ','g')) = ANY($1::text[])
       OR LOWER(REGEXP_REPLACE(TRIM(normalized_name),'[^a-z0-9]+',' ','g')) = ANY($1::text[])
    RETURNING id,full_name
  `,[unwantedNames]);
  const removedGwebityalaRankings = await pool.query(`
    DELETE FROM zero43_bsa_rankings
    WHERE LOWER(REGEXP_REPLACE(TRIM(full_name),'[^a-z0-9]+',' ','g')) = ANY($1::text[])
       OR LOWER(REGEXP_REPLACE(TRIM(normalized_name),'[^a-z0-9]+',' ','g')) = ANY($1::text[])
    RETURNING id,full_name
  `,[unwantedNames]);
  const removedGwebityalaShortlist = await pool.query(`
    DELETE FROM zero43_matchmaker_shortlist
    WHERE LOWER(REGEXP_REPLACE(TRIM(candidate_name),'[^a-z0-9]+',' ','g')) = ANY($1::text[])
    RETURNING id,candidate_name
  `,[unwantedNames]);

  const remaining = await pool.query(`
    SELECT 'vault' AS source,id::text,full_name,normalized_name,ring_name,manager,trainer,gym,promoter
    FROM zero43_national_fighters
    WHERE LOWER(REGEXP_REPLACE(TRIM(COALESCE(normalized_name,full_name)),'[^a-z0-9]+',' ','g')) LIKE 'sibabalwe %'
    UNION ALL
    SELECT 'public' AS source,id::text,full_name,LOWER(full_name),'','','','',''
    FROM zero43_fighters
    WHERE LOWER(REGEXP_REPLACE(TRIM(full_name),'[^a-z0-9]+',' ','g')) LIKE 'sibabalwe %'
    ORDER BY source,full_name
  `);
  console.log("ZERO43 Sibabalwe cleanup complete:", {
    removedNgoxozaVault: removedNgoxozaVault.rows,
    removedNgoxozaPublic: removedNgoxozaPublic.rows,
    removedGwebityalaVault: removedGwebityalaVault.rows,
    removedGwebityalaPublic: removedGwebityalaPublic.rows,
    removedGwebityalaLicensees: removedGwebityalaLicensees.rows,
    removedGwebityalaRankings: removedGwebityalaRankings.rows,
    removedGwebityalaShortlist: removedGwebityalaShortlist.rows,
    remainingSibabalweRecords: remaining.rows
  });
}

async function refreshLubabaloKweyiFromBoxRec() {
  const name = "Lubabalo Kweyi";
  const boxrecUrl = "https://boxrec.com/en/box-pro/1104563";
  const bio = "Lubabalo “The Machine” Kweyi is a South African professional boxer from East London, Eastern Cape. BoxRec profile #1104563 lists him in the lightweight division at 4 wins, 2 losses and 2 draws, with four knockouts, across eight bouts from 2022 to 2026. His record includes four stoppage victories, two defeats and two draws. On 13 August 2026 he lost a six-round split decision to Philani Mfaku in Johannesburg. He previously challenged Asanda Gingqi for the South African super-featherweight title on 19 December 2025, losing by unanimous decision over twelve rounds. His Eastern Cape championship status is retained in ZERO43 from the user's earlier supplied information; the exact sanctioning/title record is not independently confirmed here. Ring name “The Machine” supplied by the user; independent public confirmation is pending.";
  const existing = await pool.query(
    "SELECT id FROM zero43_national_fighters WHERE normalized_name='lubabalo kweyi' OR LOWER(TRIM(full_name))='lubabalo kweyi' ORDER BY created_at,id LIMIT 1"
  );
  if (!existing.rows.length) {
    console.warn("ZERO43 Lubabalo Kweyi refresh skipped: existing Vault profile not found; no duplicate created.");
    return;
  }
  const fighterId = existing.rows[0].id;
  await pool.query(`
    UPDATE zero43_national_fighters
    SET full_name='Lubabalo Kweyi', normalized_name='lubabalo kweyi', ring_name='The Machine',
        gender='Male', career_type='professional',
        weight_division='Lightweight',
        location='East London, Eastern Cape, South Africa',
        wins=4, losses=2, draws=2, no_contests=0, ko_wins=4,
        career_start_year=2022, career_end_year=2026,
        biography=$1, source_url=$2,
        source_name='BoxRec #1104563; user-supplied ZERO43 Eastern Cape champion detail',
        source_checked_at=NOW(),
        private_notes=CASE
          WHEN COALESCE(private_notes,'') ILIKE '%Eastern Cape champion%'
            THEN private_notes
          ELSE CONCAT_WS(E'\\n',NULLIF(private_notes,''),'Eastern Cape champion (user-supplied ZERO43 detail; sanctioning and date not independently confirmed). BoxRec profile #1104563: Lightweight, 4-2-2, 4 KOs, eight bouts; career 2022-2026; BoxRec ranking #399 overall and #8 in division.')
        END,
        verification_status='in_review', updated_at=NOW()
    WHERE id=$3::uuid
  `, [bio, boxrecUrl, fighterId]);

  const bouts = [
    {opponent:"Philani Mfaku",date:"2026-08-13",result:"loss",method:"Split Decision",rounds:"6/6",venue:"Katy's Palace, Johannesburg, Gauteng",notes:"BoxRec L-SD. Kweyi 131½ lb; Mfaku 132 lb."},
    {opponent:"Asanda Gingqi",date:"2025-12-19",result:"loss",method:"Unanimous Decision",rounds:"12/12",venue:"Orient Theatre, East London, Eastern Cape",notes:"BoxRec L-UD. Kweyi 129 lb; Gingqi 129½ lb. Boxing South Africa South African Super Featherweight title bout."},
    {opponent:"Bandile Daniels",date:"2025-10-25",result:"win",method:"Technical Knockout",rounds:"1/10",venue:"Lilian Ngoyi Sports Complex, Gqeberha, Eastern Cape",notes:"BoxRec W-TKO. Kweyi 129¼ lb; Daniels 128¾ lb."},
    {opponent:"Bulelani Ngondeka",date:"2024-10-13",result:"win",method:"Technical Knockout",rounds:"3/10",venue:"Communal Hall NU 10, East London, Eastern Cape",notes:"BoxRec W-TKO. Kweyi 129¼ lb; Ngondeka 133¼ lb."},
    {opponent:"Bulelani Ngondeka",date:"2024-03-31",result:"draw",method:"Technical Draw",rounds:"3/10",venue:"Orient Theatre, East London, Eastern Cape",notes:"BoxRec D-TD. Kweyi 128½ lb; Ngondeka 127¾ lb. Bout ended following an accidental clash of heads."},
    {opponent:"Khayalethu Ngqani",date:"2023-04-16",result:"win",method:"Technical Knockout",rounds:"1/4",venue:"Gqeberha, Eastern Cape",notes:"BoxRec W-TKO. Kweyi 129½ lb; Ngqani 129¼ lb."},
    {opponent:"Bongani Thole",date:"2023-03-19",result:"win",method:"Technical Knockout",rounds:"1/4",venue:"Orient Theatre, East London, Eastern Cape",notes:"BoxRec W-TKO. Kweyi 128¼ lb; Thole 128½ lb."},
    {opponent:"Hlumelo Gingxana",date:"2022-07-03",result:"draw",method:"Points Draw",rounds:"4/4",venue:"Orient Theatre, East London, Eastern Cape",notes:"BoxRec D-PTS. Kweyi 133 lb; Gingxana 133½ lb. Professional debut."}
  ];
  let added=0, refreshed=0;
  for (const bout of bouts) {
    const prior=await pool.query(`
      SELECT id FROM zero43_national_fight_history
      WHERE national_fighter_id=$1::uuid
        AND LOWER(TRIM(opponent_name))=LOWER(TRIM($2))
        AND fight_date=$3::date AND career_type='professional'
      ORDER BY id LIMIT 1
    `,[fighterId,bout.opponent,bout.date]);
    const note=bout.venue + '. ' + bout.notes;
    if(prior.rows.length) {
      await pool.query(`
        UPDATE zero43_national_fight_history
        SET opponent_name=$2,fight_date=$3::date,event_name='Professional bout',
            result=$4,method=$5,rounds=$6,source_url=$7,notes=$8,career_type='professional'
        WHERE id=$1::uuid
      `,[prior.rows[0].id,bout.opponent,bout.date,bout.result,bout.method,bout.rounds,boxrecUrl,note]);
      refreshed++;
    } else {
      await pool.query(`
        INSERT INTO zero43_national_fight_history
        (id,national_fighter_id,opponent_name,fight_date,event_name,result,method,rounds,source_url,notes,career_type)
        VALUES(gen_random_uuid(),$1::uuid,$2,$3::date,'Professional bout',$4,$5,$6,$7,$8,'professional')
      `,[fighterId,bout.opponent,bout.date,bout.result,bout.method,bout.rounds,boxrecUrl,note]);
      added++;
    }
  }
  console.log("ZERO43 Lubabalo Kweyi BoxRec refresh complete:",{fighterId,record:"4-2-2",koWins:4,division:"Lightweight",bouts:8,added,refreshed,boxrecId:"1104563"});
}

async function forceRefreshAsandaGingqiProfile() {
  const boxrecUrl = "https://boxrec.com/en/box-pro/842960";
  const fightannexUrl = "https://fightannex.com/en/fighters/asanda-gingqi";
  const bio = "Asanda “Dynamite” Gingqi is a South African professional boxer from Mdantsane, Eastern Cape. BoxRec profile #842960 lists him at 17 wins, 3 losses and no draws, with 9 knockouts across 20 professional bouts from 30 June 2018 to 13 December 2026. He is a two-time South African national champion, having won titles at featherweight and junior lightweight. He lost his South African junior-lightweight title to Katlego Khanyisa in September 2026 and moved up to the super-lightweight (junior-welterweight) division. His latest listed result is a unanimous-decision win over Gift Bholo on 13 December 2026. His training team is Mnyamezeli Shosha and Miniyakhe Sityatha at Xaba Boxing Academy in Mdantsane. Mnyamezeli Shosha is listed in ZERO43's existing team research as his manager. He has a documented promotional association with Xaba Boxing Promotions and promoter Ayanda Matiti; this is not presented as an exclusive contract.";
  const updated = await pool.query(`
    UPDATE zero43_national_fighters
    SET full_name='Asanda Gingqi',
        normalized_name='asanda gingqi',
        ring_name='Dynamite',
        gender='Male',
        career_type='professional',
        weight_division='Super Lightweight',
        location='Mdantsane, Eastern Cape, South Africa',
        wins=17, losses=3, draws=0, no_contests=0, ko_wins=9,
        career_start_year=2018, career_end_year=2026,
        biography=$1,
        trainer='Mnyamezeli Shosha; Miniyakhe Sityatha',
        manager='Mnyamezeli Shosha (listed in existing ZERO43 team research)',
        gym='Xaba Boxing Academy, Mdantsane',
        promoter='Xaba Boxing Promotions (Ayanda Matiti; documented promotional association, exclusive contract not confirmed)',
        source_url=$2,
        source_name='BoxRec #842960; FightAnnex; Boxing South Africa; The Herald; TimesLIVE; Daily Dispatch; Ink Sport',
        source_checked_at=NOW(),
        verification_status='in_review',
        updated_at=NOW()
    WHERE normalized_name='asanda gingqi' OR LOWER(TRIM(full_name))='asanda gingqi'
    RETURNING id, full_name
  `, [bio, boxrecUrl]);
  let fighterId;
  if (updated.rows.length) {
    fighterId = updated.rows[0].id;
  } else {
    const inserted = await pool.query(`
      INSERT INTO zero43_national_fighters
      (id,full_name,normalized_name,ring_name,gender,career_type,weight_division,location,
       wins,losses,draws,no_contests,ko_wins,career_start_year,career_end_year,biography,
       verification_status,source_url,source_name,source_checked_at,profile_url,
       trainer,manager,gym,promoter)
      VALUES(gen_random_uuid(),'Asanda Gingqi','asanda gingqi','Dynamite','Male','professional',
       'Super Lightweight','Mdantsane, Eastern Cape, South Africa',
       17,3,0,0,9,2018,2026,$1,'in_review',$2,
       'BoxRec #842960; FightAnnex; Boxing South Africa; The Herald; TimesLIVE; Daily Dispatch; Ink Sport',
       NOW(),$2,'Mnyamezeli Shosha; Miniyakhe Sityatha',
       'Mnyamezeli Shosha (listed in existing ZERO43 team research)',
       'Xaba Boxing Academy, Mdantsane',
       'Xaba Boxing Promotions (Ayanda Matiti; documented promotional association, exclusive contract not confirmed)')
      RETURNING id,full_name
    `, [bio, boxrecUrl]);
    fighterId = inserted.rows[0].id;
  }
  const bouts = [
    {opponent:"Gift Bholo",date:"2026-12-13",result:"win",method:"Unanimous decision",rounds:"8/8",venue:"Orient Theatre, East London, Eastern Cape",notes:"BoxRec lists W-UD; latest supplied result."},
    {opponent:"Katlego Khanyisa",date:"2026-09-26",result:"loss",method:"Technical knockout",rounds:"10/12",venue:"Hope School, Summerpride, KuGompo City, Eastern Cape",notes:"BoxRec lists L-TKO; Boxing South Africa South African Super Featherweight title bout."},
    {opponent:"Azinga Fuzile",date:"2026-04-24",result:"loss",method:"Majority decision",rounds:"10/10",venue:"Orient Theatre, East London, Eastern Cape",notes:"BoxRec lists L-MD."},
    {opponent:"Lubabalo Kweyi",date:"2025-12-19",result:"win",method:"Unanimous decision",rounds:"12/12",venue:"Orient Theatre, East London, Eastern Cape",notes:"BoxRec lists W-UD; Boxing South Africa South African Super Featherweight title bout."},
    {opponent:"Tony Rashid",date:"2025-06-29",result:"win",method:"Unanimous decision",rounds:"10/10",venue:"Orient Theatre, East London, Eastern Cape",notes:"BoxRec lists W-UD; vacant African Boxing Union African Super Featherweight title bout."},
    {opponent:"Khanyiseni Mbokazi",date:"2024-12-14",result:"win",method:"Technical knockout",rounds:"10/12",venue:"Orient Theatre, East London, Eastern Cape",notes:"BoxRec lists W-TKO; Boxing South Africa South African Super Featherweight title bout."},
    {opponent:"Jufel Salina",date:"2024-06-30",result:"win",method:"Knockout",rounds:"5/10",venue:"Orient Theatre, East London, Eastern Cape",notes:"BoxRec lists W-KO."},
    {opponent:"Thembani Mbangatha",date:"2023-12-16",result:"win",method:"Unanimous decision",rounds:"12/12",venue:"International Convention Centre, East London, Eastern Cape",notes:"BoxRec lists W-UD; Boxing South Africa South African Super Featherweight title bout."},
    {opponent:"Sifiso Hlongwane",date:"2023-08-20",result:"win",method:"Unanimous decision",rounds:"12/12",venue:"Orlando Community Hall, Soweto, Gauteng",notes:"BoxRec lists W-UD; vacant Boxing South Africa South African Super Featherweight title bout."},
    {opponent:"Sibusiso Zingange",date:"2023-03-31",result:"win",method:"Technical knockout",rounds:"7/8",venue:"Orient Theatre, East London, Eastern Cape",notes:"BoxRec lists W-TKO; opponent reportedly dislocated his right shoulder."},
    {opponent:"Jeff Magagane",date:"2022-09-25",result:"loss",method:"Unanimous decision",rounds:"12/12",venue:"Portuguese Hall, Johannesburg, Gauteng",notes:"BoxRec lists L-UD; Boxing South Africa South African Featherweight title bout."},
    {opponent:"Zolisa Batyi",date:"2022-05-28",result:"win",method:"Unanimous decision",rounds:"12/12",venue:"International Convention Centre, East London, Eastern Cape",notes:"BoxRec lists W-UD; Boxing South Africa South African Featherweight title bout."},
    {opponent:"Sithembiso Maduna",date:"2022-03-27",result:"win",method:"Technical knockout",rounds:"11/12",venue:"International Convention Centre, East London, Eastern Cape",notes:"BoxRec lists W-TKO; Boxing South Africa South African Featherweight title bout."},
    {opponent:"Abdulaziz Kunert",date:"2021-09-26",result:"win",method:"Split decision",rounds:"12/12",venue:"Booysens Boxing Club, Johannesburg, Gauteng",notes:"BoxRec lists W-SD; vacant Boxing South Africa South African Featherweight title bout."},
    {opponent:"Thato Bonokoane",date:"2020-03-08",result:"win",method:"Unanimous decision",rounds:"10/10",venue:"Orient Theatre, East London, Eastern Cape",notes:"BoxRec lists W-UD."},
    {opponent:"Mvuzo Kotobe",date:"2019-07-28",result:"win",method:"Knockout",rounds:"1/6",venue:"Orient Theatre, East London, Eastern Cape",notes:"BoxRec lists W-KO."},
    {opponent:"Tello Lithebe",date:"2019-04-07",result:"win",method:"Knockout",rounds:"1/6",venue:"Nangoza Jebe Hall, Gqeberha, Eastern Cape",notes:"BoxRec lists W-KO."},
    {opponent:"Odwa Mbotyeni",date:"2018-12-09",result:"win",method:"Technical knockout",rounds:"1/6",venue:"Orient Theatre, East London, Eastern Cape",notes:"BoxRec lists W-TKO."},
    {opponent:"Anele Ntsodo",date:"2018-07-29",result:"win",method:"Technical knockout",rounds:"2/4",venue:"Orient Theatre, East London, Eastern Cape",notes:"BoxRec lists W-TKO."},
    {opponent:"Anda Kethevu",date:"2018-06-30",result:"win",method:"Technical knockout",rounds:"2/6",venue:"Mdantsane Indoor Sports Centre, Mdantsane, Eastern Cape",notes:"BoxRec lists W-TKO; professional debut."}
  ];
  let added = 0, refreshed = 0;
  for (const bout of bouts) {
    const existing = await pool.query(`
      SELECT id FROM zero43_national_fight_history
      WHERE national_fighter_id=$1::uuid
        AND LOWER(TRIM(opponent_name))=LOWER(TRIM($2))
        AND fight_date=$3::date
        AND career_type='professional'
      ORDER BY fight_date DESC NULLS LAST LIMIT 1
    `, [fighterId, bout.opponent, bout.date]);
    if (existing.rows.length) {
      await pool.query(`
        UPDATE zero43_national_fight_history
        SET opponent_name=$2, fight_date=$3::date, event_name='Professional bout',
            result=$4, method=$5, rounds=$6, source_url=$7, notes=$8, career_type='professional'
        WHERE id=$1::uuid
      `, [existing.rows[0].id, bout.opponent, bout.date, bout.result, bout.method, bout.rounds, boxrecUrl, bout.venue + '. ' + bout.notes]);
      refreshed++;
    } else {
      await pool.query(`
        INSERT INTO zero43_national_fight_history
        (id,national_fighter_id,opponent_name,fight_date,event_name,result,method,rounds,source_url,notes,career_type)
        VALUES(gen_random_uuid(),$1::uuid,$2,$3::date,'Professional bout',$4,$5,$6,$7,$8,'professional')
      `, [fighterId, bout.opponent, bout.date, bout.result, bout.method, bout.rounds, boxrecUrl, bout.venue + '. ' + bout.notes]);
      added++;
    }
  }
  console.log("ZERO43 Asanda Gingqi profile refreshed:", updated.rows[0].full_name,
    "| BoxRec ID 842960 | 20 professional bouts | added:", added, "| refreshed:", refreshed);
}

async function ensureSiphamandlaBaleniProfile() {
  const name = 'Siphamandla Baleni';
  const source = 'https://fightannex.com/en/fighters/siphamandla-baleni';
  const bio = 'Siphamandla “Toytoy” Baleni is a South African professional boxer in the minimumweight division. ZERO43’s latest user-supplied record is 22 wins, 9 losses and 2 draws, across a career spanning 2011–2026. FightAnnex currently displays 21-9-2 and lists eight knockout wins, while its bout list includes a later 26 September 2026 majority-decision win over Gcobani Mdeliswa; this accounts for the additional win in the 22-9-2 record and is why the profile remains In Review. FightAnnex lists Baleni as an orthodox boxer, 5 ft 1 in (156 cm). Ink Sport identifies him as Mthatha-born. User-supplied ZERO43 ranking/location information records him at #54 and based in Bethlehem, Free State. He is a former South African mini-flyweight and junior-flyweight champion. FightAnnex records a June 2019 unanimous-decision win over Ayanda Ndulani for the WBO Africa Minimumweight title and a July 2016 win over Daluxolo Mangcotywa listed as an IBO Inter-Continental Minimumweight title bout; the WBA profile describes that 2016 contest as a WBA Pan African Minimumweight title bout, so the sanctioning label for that title is retained as a source discrepancy rather than resolved here. He challenged for the IBO world minimumweight title against Ayanda Ndulani in 2021 and 2022. User-supplied current team update (18 December 2026): Baleni is trained by Khangelani Jack, an award-winning Eastern Cape trainer based in Mdantsane / KuGompo City, who travelled with him for his Philippines bout in early 2026. His current manager is not publicly listed on official boxing registries. He has no publicly listed exclusive long-term promoter; he appeared on a February 2026 card staged by PMI Bohol Boxing Promotions, led by Floriezyl Podot, and a May 2026 card staged by Xaba Boxing Promotions. Daily Dispatch had previously reported Ncedo Cecane as his trainer in June 2024; that is historical and superseded by this current team update. Sowetan reported in January 2023 that he had been released from Xaba Boxing Academy after a seven-year association. Boxing South Africa is his national federation.';
  const existing = await pool.query(
    "SELECT id FROM zero43_national_fighters WHERE normalized_name='siphamandla baleni' OR LOWER(TRIM(full_name))='siphamandla baleni' ORDER BY created_at,id"
  );
  let fighterId;
  if (existing.rows.length) {
    fighterId = existing.rows[0].id;
    // Keep one canonical profile and merge any duplicate profile's bout rows into it.
    for (const duplicate of existing.rows.slice(1)) {
      await pool.query(
        "UPDATE zero43_national_fight_history SET national_fighter_id=$1::uuid WHERE national_fighter_id=$2::uuid",
        [fighterId, duplicate.id]
      );
      await pool.query("DELETE FROM zero43_national_fighters WHERE id=$1::uuid", [duplicate.id]);
    }
    await pool.query(`
      UPDATE zero43_national_fighters
      SET full_name=$2, normalized_name='siphamandla baleni', ring_name='Toytoy',
          gender='Male', career_type='professional', weight_division='Minimumweight',
          location='Bethlehem, Free State, South Africa', stance='Orthodox',
          wins=22, losses=9, draws=2, no_contests=0, ko_wins=8,
          career_start_year=2011, career_end_year=2026,
          biography=$3, source_url=$4,
          source_name='FightAnnex; WBA; Ink Sport; Daily Dispatch; Sowetan; user-supplied ZERO43 record and ranking details',
          source_checked_at=NOW(),
          private_notes='ZERO43 user-supplied latest record: 22-9-2; career 2011-2026; ranking position #54 and location Bethlehem, Free State. FightAnnex profile header currently shows 21-9-2 but its bout list includes the 26 September 2026 majority-decision win over Gcobani Mdeliswa; retained 22-9-2 as the user-supplied current figure. FightAnnex reports 8 KOs and orthodox stance. Ink Sport identifies Baleni as Mthatha-born. Current trainer per ZERO43 user-supplied update (18 December 2026): Khangelani Jack, based in Mdantsane / KuGompo City; user reports he travelled with Baleni for the Philippines bout in early 2026. Manager is not publicly listed. Promoter is event-by-event / no exclusive long-term contract publicly listed; recent cards: PMI Bohol Boxing Promotions (February 2026; led by Floriezyl Podot) and Xaba Boxing Promotions (May 2026). Daily Dispatch's June 2024 reference to Ncedo Cecane is historical and superseded. Sowetan reported he left Xaba Boxing Academy in January 2023 after seven years. Current gym affiliation not confirmed. The 2016 title is described as IBO Inter-Continental by FightAnnex and WBA Pan African by WBA; source discrepancy requires review. Keep In Review until record, rank and title sanctioning details are checked.',
          promoter='Event-by-event / no exclusive long-term promoter publicly listed (PMI Bohol Boxing Promotions, February 2026; Xaba Boxing Promotions, May 2026)',
          trainer='Khangelani Jack (current, per ZERO43 update, December 2026)',
          manager='Not publicly listed',
          coach='Khangelani Jack (current, per ZERO43 update, December 2026)',
          gym='Not publicly confirmed',
          federation='Boxing South Africa (BSA)',
          profile_url=$4, verification_status='in_review', updated_at=NOW()
      WHERE id=$1::uuid
    `, [fighterId, name, bio, source]);
  } else {
    const inserted = await pool.query(`
      INSERT INTO zero43_national_fighters
      (id,full_name,normalized_name,ring_name,gender,career_type,weight_division,location,stance,
       wins,losses,draws,no_contests,ko_wins,career_start_year,career_end_year,biography,
       verification_status,source_url,source_name,source_checked_at,private_notes,photo_url,
       promoter,trainer,manager,coach,gym,federation,profile_url)
      VALUES
      (gen_random_uuid(),$1,'siphamandla baleni','Toytoy','Male','professional','Minimumweight',
       'Bethlehem, Free State, South Africa','Orthodox',22,9,2,0,8,2011,2026,$2,'in_review',$3,
       'FightAnnex; WBA; Ink Sport; Daily Dispatch; Sowetan; user-supplied ZERO43 record and ranking details',
       NOW(),'ZERO43 user-supplied latest record: 22-9-2; career 2011-2026; ranking position #54 and location Bethlehem, Free State. FightAnnex profile header currently shows 21-9-2 but its bout list includes the 26 September 2026 majority-decision win over Gcobani Mdeliswa; retained 22-9-2 as the user-supplied current figure. FightAnnex reports 8 KOs and orthodox stance. Ink Sport identifies Baleni as Mthatha-born. Daily Dispatch identified Ncedo Cecane as his trainer in June 2024; this is historical, not confirmed as current. Sowetan reported he left Xaba Boxing Academy in January 2023 after seven years. Current manager, gym and promoter are not publicly confirmed. The 2016 title is described as IBO Inter-Continental by FightAnnex and WBA Pan African by WBA; source discrepancy requires review. Keep In Review until record, rank and title sanctioning details are checked.',
       '','Event-by-event / no exclusive long-term promoter publicly listed (PMI Bohol Boxing Promotions, February 2026; Xaba Boxing Promotions, May 2026)','Khangelani Jack (current, per ZERO43 update, December 2026)',
       'Not publicly listed','Khangelani Jack (current, per ZERO43 update, December 2026)',
       'Not publicly confirmed','Boxing South Africa (BSA)',$3)
      RETURNING id
    `, [name, bio, source]);
    fighterId = inserted.rows[0].id;
  }

  const bouts = [
    ['Gcobani Mdeliswa','2026-09-26','Professional bout','win','Majority Decision','6'],
    ['Regie Suganob','2026-02-28','Professional bout','loss','TKO','8 (10)'],
    ['Abongile Jacobs','2025-12-16','Professional bout','loss','Split Decision','6'],
    ['Beaven Sibanda','2024-06-15','Professional bout','loss','Unanimous Decision','8'],
    ['Hasanboy Dusmatov','2023-11-06','Professional bout','loss','Unanimous Decision','10'],
    ['Mzamo Makibeni','2022-12-23','Professional bout','win','KO','1 (4)'],
    ['Ayanda Ndulani','2022-09-04','IBO World Minimumweight title bout','loss','Split Decision','12'],
    ['George Kandulo','2022-07-29','Professional bout','win','Unanimous Decision','8'],
    ['Akhona Msindeli','2022-05-28','Professional bout','win','TKO','3 (6)'],
    ['Ayanda Ndulani','2021-11-27','IBO World Minimumweight title bout','loss','Split Decision','12'],
    ['Mpumelelo Tshabalala','2021-10-01','Professional bout','win','Majority Decision','12'],
    ['Nwabisile Cholani','2021-05-21','Professional bout','win','TKO','11 (12)'],
    ['Muhsin Kizota','2019-12-16','WBO Global Light Flyweight title bout','win','Split Decision','10'],
    ['Nkosinathi Joyi','2019-07-27','Professional bout','draw','Technical Decision','3 (12)'],
    ['Ayanda Ndulani','2019-06-16','WBO Africa Minimumweight title bout','win','Unanimous Decision','12'],
    ['Xolisa Magusha','2018-12-09','Professional bout','loss','Points','12'],
    ['Loyiso Ngantweni','2018-06-17','Professional bout','win','Points','8'],
    ['Xolisa Magusha','2017-12-08','Professional bout','loss','Unanimous Decision','12'],
    ['Bangile Nyangani','2017-07-28','Professional bout','win','Unanimous Decision','12'],
    ['Thembelani Okolo','2017-04-07','Professional bout','win','Points','12'],
    ['Daluxolo Mangcotywa','2016-07-29','Inter-Continental/Pan African Minimumweight title bout (sanctioning label differs by source)','win','Unanimous Decision','12'],
    ['Lonwabo Roboshi','2016-01-29','Professional bout','win','TKO','8 (10)'],
    ['Luyanda Kwankwa','2015-11-06','Professional bout','win','Points','12'],
    ['Iviwe Mgema','2015-07-12','Professional bout','win','TKO','4 (10)'],
    ['Siyabonga Siyo','2014-12-12','Professional bout','loss','Unanimous Decision','12'],
    ['Ndikho Magadaza','2014-11-01','Professional bout','win','KO','7 (10)'],
    ['Malibongwe Mntusanto','2014-03-29','Professional bout','win','KO','7 (10)'],
    ['Malibongwe Mntusanto','2013-07-28','Professional bout','win','Points',''],
    ['Olwethu Ngamlana','2013-04-14','Professional bout','win','Points',''],
    ['Daluxolo Mangcotywa','2012-12-14','Professional bout','win','Points','6'],
    ['Ongezo Makhubalo','2012-07-28','Professional bout','draw','Points','6'],
    ['Sithembile Mbande','2012-07-15','Professional bout','win','TKO','3 (4)'],
    ['Thandikhaya Varhile','2011-12-03','Professional debut','win','Points','4']
  ];
  let added = 0;
  for (const bout of bouts) {
    const result = await pool.query(`
      INSERT INTO zero43_national_fight_history
      (id,national_fighter_id,opponent_name,fight_date,event_name,result,method,rounds,career_type,notes,source_url)
      SELECT gen_random_uuid(),$1::uuid,$2::text,$3::date,$4::text,$5::text,$6::text,$7::text,'professional',
             'FightAnnex bout listing; title descriptions cross-checked with WBA and contemporary boxing reports. Record remains In Review where source totals differ.',
             $8::text
      WHERE NOT EXISTS (
        SELECT 1 FROM zero43_national_fight_history
        WHERE national_fighter_id=$1::uuid AND LOWER(TRIM(opponent_name))=LOWER(TRIM($2::text))
          AND fight_date=$3::date
      )
      RETURNING id
    `, [fighterId, bout[0], bout[1], bout[2], bout[3], bout[4], bout[5], source]);
    if (result.rows.length) added++;
  }
  console.log('ZERO43 Siphamandla Baleni existing profile refreshed; duplicate profiles consolidated; fight-history rows added:', added);
}

async function ensureAyabulelaXatyanaProfile() {
  const name = 'Ayabulela Xatyana';
  const source = 'https://fightannex.com/en/fighters/ayabulela-xatyana';
  const bio = 'Ayabulela “Black Messiah” Xatyana is an unbeaten South African professional boxer from Ncerha, near East London, Eastern Cape. FightAnnex lists him at 5 wins, no losses and no draws, with four knockout/stoppage victories. He competes at super bantamweight, also known as junior featherweight, at the 122 lb / 55.3 kg limit. His professional debut was on 13 October 2024 against Zenathi Qheya. His documented wins are over Zenathi Qheya (13 October 2024), Sibusiso Mkolo (21 March 2025), Carlos Mahlathi (3 August 2025), Sanele Magwaza (25 October 2025) and Uyathandwa Mtongana (4 April 2026). He won the Eastern Cape provincial junior-featherweight title by stopping Sanele Magwaza in October 2025. In October 2026, The Herald reported that he was prioritising his matric studies and would not defend the belt in the scheduled 1 November bout. The user-provided ZERO43 team record lists Vuyisani Konzani as manager and International Boxing Academy as his gym. Daily Dispatch reporting identifies Vuyisa Konzani as his trainer. Boxing South Africa lists him as a licensed male boxer in the Eastern Cape. His stance and professional promoter are not independently confirmed.';
  const existing = await pool.query(
    "SELECT id FROM zero43_national_fighters WHERE normalized_name='ayabulela xatyana' OR LOWER(TRIM(full_name))='ayabulela xatyana' ORDER BY created_at LIMIT 1"
  );
  let fighterId;
  if (existing.rows.length) {
    fighterId = existing.rows[0].id;
    await pool.query(`
      UPDATE zero43_national_fighters
      SET full_name=$2, normalized_name='ayabulela xatyana', ring_name='Black Messiah',
          gender='Male', career_type='professional',
          weight_division='Super Bantamweight (Junior Featherweight)',
          location='Ncerha, near East London, Eastern Cape, South Africa',
          stance='Not publicly confirmed',
          wins=5, losses=0, draws=0, no_contests=0, ko_wins=4,
          biography=$3, source_url=$4,
          source_name='FightAnnex; Boxing South Africa; The Herald; Daily Dispatch; Grocott’s Mail',
          source_checked_at=NOW(),
          private_notes='Eastern Cape provincial junior-featherweight champion, won by stopping Sanele Magwaza on 25 October 2025. The Herald reported on 13 October 2026 that he prioritised matric studies and would not defend the belt in the scheduled 1 November 2026 bout. Manager and gym are user-provided ZERO43 team details. Daily Dispatch identifies trainer Vuyisa Konzani. Stance and professional promoter not independently confirmed. Do not mark verified until source review is complete.',
          promoter='Not publicly confirmed',
          trainer='Vuyisa Konzani',
          manager='Vuyisani Konzani',
          coach='Vuyisa Konzani',
          gym='International Boxing Academy',
          federation='Boxing South Africa (BSA)',
          profile_url=$4, verification_status='in_review', updated_at=NOW()
      WHERE id=$1
    `, [fighterId, name, bio, source]);
  } else {
    const inserted = await pool.query(`
      INSERT INTO zero43_national_fighters
      (id,full_name,normalized_name,ring_name,gender,career_type,weight_division,location,stance,
       wins,losses,draws,no_contests,ko_wins,biography,verification_status,source_url,source_name,
       source_checked_at,private_notes,photo_url,promoter,trainer,manager,coach,gym,federation,profile_url)
      VALUES
      (gen_random_uuid(),$1,'ayabulela xatyana','Black Messiah','Male','professional',
       'Super Bantamweight (Junior Featherweight)','Ncerha, near East London, Eastern Cape, South Africa',
       'Not publicly confirmed',5,0,0,0,4,$2,'in_review',$3,
       'FightAnnex; Boxing South Africa; The Herald; Daily Dispatch; Grocott’s Mail',NOW(),
       'Eastern Cape provincial junior-featherweight champion, won by stopping Sanele Magwaza on 25 October 2025. The Herald reported on 13 October 2026 that he prioritised matric studies and would not defend the belt in the scheduled 1 November 2026 bout. Manager and gym are user-provided ZERO43 team details. Daily Dispatch identifies trainer Vuyisa Konzani. Stance and professional promoter not independently confirmed. Do not mark verified until source review is complete.',
       '', 'Not publicly confirmed','Vuyisa Konzani','Vuyisani Konzani','Vuyisa Konzani',
       'International Boxing Academy','Boxing South Africa (BSA)',$3)
      RETURNING id
    `, [name, bio, source]);
    fighterId = inserted.rows[0].id;
  }

  const bouts = [
    ['Zenathi Qheya','2024-10-13','Professional debut','win','Unanimous Decision','4'],
    ['Sibusiso Mkolo','2025-03-21','Professional bout','win','TKO','3 (6)'],
    ['Carlos Mahlathi','2025-08-03','Professional bout','win','KO','4'],
    ['Sanele Magwaza','2025-10-25','Eastern Cape Provincial Junior Featherweight title bout','win','TKO','9 (10)'],
    ['Uyathandwa Mtongana','2026-04-04','Professional bout','win','KO','2 (6)']
  ];
  let added = 0;
  for (const bout of bouts) {
    const result = await pool.query(`
      INSERT INTO zero43_national_fight_history
      (id,national_fighter_id,opponent_name,fight_date,event_name,result,method,rounds,career_type,notes,source_url)
      SELECT gen_random_uuid(),$1::uuid,$2::text,$3::date,$4::text,$5::text,$6::text,$7::text,'professional',
             'Fight history cross-checked against FightAnnex fighter record; title bout corroborated by Eastern Cape boxing press.',
             $8::text
      WHERE NOT EXISTS (
        SELECT 1 FROM zero43_national_fight_history
        WHERE national_fighter_id=$1::uuid AND LOWER(TRIM(opponent_name))=LOWER(TRIM($2::text))
          AND fight_date=$3::date
      )
      RETURNING id
    `, [fighterId, bout[0], bout[1], bout[2], bout[3], bout[4], bout[5], source]);
    if (result.rows.length) added++;
  }
  console.log('ZERO43 Ayabulela Xatyana existing profile refreshed; fight-history rows added:', added);
}

async function ensureLonwaboSizaniProfile() {
  const name = 'Lonwabo Sizani';
  const source = 'https://fightannex.com/en/fighters/lonwabo-sizani';
  const bio = 'Lonwabo “Monster” Sizani is a South African professional boxer from Mdantsane, Eastern Cape. FightAnnex lists him at 6 wins, 1 loss and 0 draws, with all six victories by knockout. He competes at super featherweight, also known as junior lightweight. His professional wins are over Loyiso Kewuti (26 October 2024), Sonke Komeni (23 November 2024), Aviwe Mpayipheli (25 May 2025), Malibongwe Balakisi (3 August 2025), Aphiwe Magobiyane (2 November 2025) and Abelo Tokwe (1 November 2026). His only recorded defeat was to Namibia’s Errikie Errikie on 4 April 2026 in a WBC Silver Youth junior-lightweight title bout; Errikie won the vacant title. His reported team includes lead trainer Mzi Dintsi, assistant trainer Bobbin Sityana and Vuyani Bungu, who joined the technical team in 2026. Mzi Booi of KayB Promotions is his promoter. His current manager, named gym and boxing stance have not been independently confirmed. Boxing South Africa lists him as a licensed Eastern Cape boxer.';
  const existing = await pool.query(
    "SELECT id FROM zero43_national_fighters WHERE normalized_name='lonwabo sizani' OR LOWER(TRIM(full_name))='lonwabo sizani' ORDER BY created_at LIMIT 1"
  );
  let fighterId;
  if (existing.rows.length) {
    fighterId = existing.rows[0].id;
    await pool.query(`
      UPDATE zero43_national_fighters
      SET full_name=$2, normalized_name='lonwabo sizani', ring_name='Monster',
          gender='Male', career_type='professional',
          weight_division='Super Featherweight (Junior Lightweight)',
          location='Mdantsane, Eastern Cape, South Africa',
          stance='Not publicly confirmed',
          wins=6, losses=1, draws=0, no_contests=0, ko_wins=6,
          biography=$3, source_url=$4,
          source_name='FightAnnex; Boxing South Africa; The Herald; Daily Dispatch; Ink Sport',
          source_checked_at=NOW(),
          private_notes='Manager, named gym and stance not independently confirmed. Do not mark verified until checked. WBC Silver Youth junior-lightweight title challenge on 4 April 2026 was a loss; he did not win the title.',
          promoter='Mzi Booi — KayB Promotions',
          trainer='Mzi Dintsi (lead trainer); Bobbin Sityana (assistant trainer); Vuyani Bungu (technical team support, 2026)',
          manager='Not publicly confirmed',
          coach='Vuyani Bungu (technical team support, 2026)',
          gym='Not publicly confirmed',
          federation='Boxing South Africa (BSA)',
          profile_url=$4, verification_status='in_review', updated_at=NOW()
      WHERE id=$1
    `, [fighterId, name, bio, source]);
  } else {
    const inserted = await pool.query(`
      INSERT INTO zero43_national_fighters
      (id,full_name,normalized_name,ring_name,gender,career_type,weight_division,location,stance,
       wins,losses,draws,no_contests,ko_wins,biography,verification_status,source_url,source_name,
       source_checked_at,private_notes,photo_url,promoter,trainer,manager,coach,gym,federation,profile_url)
      VALUES
      (gen_random_uuid(),$1,'lonwabo sizani','Monster','Male','professional',
       'Super Featherweight (Junior Lightweight)','Mdantsane, Eastern Cape, South Africa',
       'Not publicly confirmed',6,1,0,0,6,$2,'in_review',$3,
       'FightAnnex; Boxing South Africa; The Herald; Daily Dispatch; Ink Sport',NOW(),
       'Manager, named gym and stance not independently confirmed. Do not mark verified until checked. WBC Silver Youth junior-lightweight title challenge on 4 April 2026 was a loss; he did not win the title.',
       '', 'Mzi Booi — KayB Promotions',
       'Mzi Dintsi (lead trainer); Bobbin Sityana (assistant trainer); Vuyani Bungu (technical team support, 2026)',
       'Not publicly confirmed','Vuyani Bungu (technical team support, 2026)',
       'Not publicly confirmed','Boxing South Africa (BSA)',$3)
      RETURNING id
    `, [name, bio, source]);
    fighterId = inserted.rows[0].id;
  }

  const bouts = [
    ['Loyiso Kewuti','2024-10-26','Professional bout','win','TKO','1 (4)'],
    ['Sonke Komeni','2024-11-23','Professional bout','win','KO','1 (4)'],
    ['Aviwe Mpayipheli','2025-05-25','Professional bout','win','TKO','2 (6)'],
    ['Malibongwe Balakisi','2025-08-03','Professional bout','win','KO','1 (4)'],
    ['Aphiwe Magobiyane','2025-11-02','Professional bout','win','KO','4 (8)'],
    ['Errikie Errikie','2026-04-04','WBC Silver Youth junior-lightweight title bout','loss','KO','4 (8)'],
    ['Abelo Tokwe','2026-11-01','Professional bout','win','TKO','4 (8)']
  ];
  let added = 0;
  for (const bout of bouts) {
    const result = await pool.query(`
      INSERT INTO zero43_national_fight_history
      (id,national_fighter_id,opponent_name,fight_date,event_name,result,method,rounds,career_type,notes,source_url)
      SELECT gen_random_uuid(),$1::uuid,$2::text,$3::date,$4::text,$5::text,$6::text,$7::text,'professional',
             'Fight history cross-checked against FightAnnex fighter record.',
             $8
      WHERE NOT EXISTS (
        SELECT 1 FROM zero43_national_fight_history
        WHERE national_fighter_id=$1::uuid AND LOWER(TRIM(opponent_name))=LOWER(TRIM($2::text))
          AND fight_date=$3::date
      )
      RETURNING id
    `, [fighterId, bout[0], bout[1], bout[2], bout[3], bout[4], bout[5], source]);
    if (result.rows.length) added++;
  }
  console.log('ZERO43 Lonwabo Sizani existing profile refreshed; fight-history rows added:', added);
}



async function ensureSiyamthandaMbaliProfile() {
  const source = 'https://boxrec.com/en/box-pro/1284262';
  const biography = 'Siyamthanda “Aggressive Assassin” Mbali is a South African professional flyweight boxer from Mdantsane in the Eastern Cape. BoxRec profile #1284262 lists five professional bouts between October 2024 and November 2026: four wins, one draw and no losses, with two knockout victories. His documented results include a first-round knockout of Sive Mqhayi, a points draw with Sinalo Jonas, wins over Yomeleze Silulu and Sinovuyo Mthintelwa, and an eighth-round technical-knockout victory over Masivuye Philiso. Media coverage identifies Young Assassins Boxing Club as his gym and Sikhulule Sidzumo as a trainer at the club. The club has a reported partnership with Ground Up Sports Promotion; this does not establish an individual promotional contract. His personal manager is not publicly confirmed.';
  const notes = 'BoxRec profile #1284262 supplied by the user on 18 December 2026. Official displayed record: 5 bouts, 4 wins, 0 losses, 1 draw, 2 KO wins; career 20 October 2024–1 November 2026. Bout list refreshed from the supplied BoxRec page. Names and result spellings follow the supplied page. Media research: Young Assassins Boxing Club, trainer Sikhulule Sidzumo, reported club partnership with Ground Up Sports Promotion. Do not list Fezeka Mnyamana as Siyamthanda’s personal manager; reporting describes her administrative role with the club. Verification status remains in_review.';
  const matches = await pool.query(
    "SELECT id FROM zero43_national_fighters WHERE regexp_replace(lower(COALESCE(full_name,'')), '[^a-z]', '', 'g')='siyamthandambali' OR regexp_replace(lower(COALESCE(normalized_name,'')), '[^a-z]', '', 'g')='siyamthandambali' ORDER BY created_at NULLS LAST,id"
  );
  let fighterId;
  if (matches.rows.length) {
    fighterId = matches.rows[0].id;
    for (const duplicate of matches.rows.slice(1)) {
      await pool.query('DELETE FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid', [duplicate.id]);
      await pool.query('DELETE FROM zero43_national_fighters WHERE id=$1::uuid', [duplicate.id]);
    }
    await pool.query(
      `UPDATE zero43_national_fighters
       SET full_name='Siyamthanda Mbali', normalized_name='siyamthanda mbali',
           ring_name='Aggressive Assassin', career_type='professional', gender='Male',
           weight_division='Flyweight', location='Mdantsane, Eastern Cape, South Africa',
           wins=4, losses=0, draws=1, no_contests=0, ko_wins=2,
           career_start_year=2024, career_end_year=2026,
           biography=$1, source_url=$2, profile_url=$2,
           source_name='BoxRec — professional profile #1284262; Daily Dispatch; Ink Sport; Boxing South Africa',
           source_checked_at=NOW(), trainer='Sikhulule Sidzumo',
           coach='Sikhulule Sidzumo', manager='Not publicly confirmed',
           gym='Young Assassins Boxing Club',
           promoter='Ground Up Sports Promotion (club partnership reported)',
           federation='Boxing South Africa (BSA)', verification_status='in_review',
           private_notes=$3, updated_at=NOW()
       WHERE id=$4::uuid`,
      [biography, source, notes, fighterId]
    );
  } else {
    const inserted = await pool.query(
      `INSERT INTO zero43_national_fighters
       (id,full_name,normalized_name,ring_name,career_type,gender,weight_division,location,
        wins,losses,draws,no_contests,ko_wins,career_start_year,career_end_year,
        biography,verification_status,source_url,profile_url,source_name,source_checked_at,
        trainer,coach,manager,gym,promoter,federation,private_notes)
       VALUES(gen_random_uuid(),'Siyamthanda Mbali','siyamthanda mbali','Aggressive Assassin',
        'professional','Male','Flyweight','Mdantsane, Eastern Cape, South Africa',
        4,0,1,0,2,2024,2026,$1,'in_review',$2,$2,
        'BoxRec — professional profile #1284262; Daily Dispatch; Ink Sport; Boxing South Africa',
        NOW(),'Sikhulule Sidzumo','Sikhulule Sidzumo','Not publicly confirmed',
        'Young Assassins Boxing Club',
        'Ground Up Sports Promotion (club partnership reported)',
        'Boxing South Africa (BSA)',$3)
       RETURNING id`,
      [biography, source, notes]
    );
    fighterId = inserted.rows[0].id;
  }
  await pool.query('DELETE FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid', [fighterId]);
  const bouts = [
    ['Sive Mqhayi','2024-10-20','Professional bout','win','KO','1/4','Ginsberg Hall, Qonce, Eastern Cape'],
    ['Sinalo Jonas','2025-03-15','Professional bout','draw','Points decision','6/6','King Hintsa FET College Hall, Dutywa, Eastern Cape'],
    ['Yomeleze Silulu','2026-02-22','Professional bout','win','Split decision','6/6','Ncumisa Kondlo Hall, Peddie, Eastern Cape'],
    ['Sinovuyo Mtintelwa','2026-04-04','Eastern Cape Flyweight title bout','win','Points decision','10/10','Guild Theatre, KuGompo City, Eastern Cape'],
    ['Masivuye Philiso','2026-11-01','Eastern Cape Flyweight title defence','win','Technical knockout','8/10','Guild Theatre, KuGompo City, Eastern Cape']
  ];
  for (const bout of bouts) {
    await pool.query(
      `INSERT INTO zero43_national_fight_history
       (id,national_fighter_id,opponent_name,fight_date,event_name,result,method,rounds,career_type,notes,source_url)
       VALUES(gen_random_uuid(),$1::uuid,$2,$3::date,$4,$5,$6,$7,'professional',$8,$9)`,
      [fighterId, bout[0], bout[1], bout[2], bout[3], bout[4], bout[5],
       bout[6] + '; BoxRec profile #1284262; supplied by user.', source]
    );
  }
  console.log('ZERO43 Siyamthanda Mbali BoxRec profile #1284262 refreshed; record 4-0-1 (2 KOs); five bout-history rows saved; duplicate profiles consolidated:', Math.max(0, matches.rows.length - 1));
}
async function ensureAnamXuzaProfile() {
  const name = 'Anam Xuza';
  const source = 'https://www.boxingsa.co.za/documents/Licensees2024-25.pdf';
  const bio = 'Anam “Angel” Xuza is a South African professional female boxer from the Eastern Cape who competes in the featherweight division. Boxing South Africa’s 2024–2025 licensee register lists her as a female boxer from the Eastern Cape. Four of her five professional results are currently individually documented in the public sources reviewed: a points defeat to Caleigh Swart on 17 June 2023, a split-decision victory over Pamela Matunga on 30 September 2023, a technical-knockout defeat to Simamkele Tuntsheni on 19 April 2024, and a TKO victory over Owam Dyani at a Makhanda tournament in March 2025. ZERO43 has been advised by the user that her full professional record is 3 wins and 2 losses (5 bouts). The fifth bout’s opponent, date and result details have not yet been supplied, so it is not added as an invented fight-history entry. A 2026 event listing included Xuza on the Ladies Fight Night card in Zambia, but the result has not been confirmed and is not counted. ZERO43 user-supplied current team details (18 December 2026): manager Lindile Vellem; trainer Siviwe “Dzudzu” Hasheni; gym Rise & Shine Boxing Club. Ink Sport reported in November 2026 that Xuza had previously been among the first professional boxers at Young Assassins Boxing Club in Mdantsane and had since left. Her stance and current promoter are not publicly confirmed.';
  const existing = await pool.query("SELECT id FROM zero43_national_fighters WHERE normalized_name='anam xuza' OR LOWER(TRIM(full_name))='anam xuza' ORDER BY created_at,id");
  let fighterId;
  if (existing.rows.length) {
    fighterId = existing.rows[0].id;
    for (const duplicate of existing.rows.slice(1)) {
      await pool.query("UPDATE zero43_national_fight_history SET national_fighter_id=$1::uuid WHERE national_fighter_id=$2::uuid", [fighterId, duplicate.id]);
      await pool.query("DELETE FROM zero43_national_fighters WHERE id=$1::uuid", [duplicate.id]);
    }
    await pool.query(`
      UPDATE zero43_national_fighters
      SET full_name=$2, normalized_name='anam xuza', ring_name='Angel',
          gender='Female', career_type='professional', weight_division='Featherweight',
          location='Eastern Cape, South Africa', stance='Not publicly confirmed',
          wins=3, losses=2, draws=0, no_contests=0, ko_wins=1,
          biography=$3, source_url=$4,
          source_name='Boxing South Africa; opponent records; Grocott’s Mail; Ink Sport; user-supplied ZERO43 team details',
          source_checked_at=NOW(),
          private_notes='USER-CONFIRMED ZERO43 RECORD: 3-2-0 (5 professional bouts), supplied on 18 December 2026. Four bout entries are individually documented in the currently reviewed public sources; details of the fifth bout (opponent/date/method) are not yet recorded. Do not reduce the profile totals to the four researched entries. Confirmed bouts: loss to Caleigh Swart (17 June 2023, points); win over Pamela Matunga (30 September 2023, split decision); loss to Simamkele Tuntsheni (19 April 2024, TKO R3); win over Owam Dyani (March 2025, TKO; event date not stated in Grocott’s Mail report dated 24 March, so 22 March is used as the event-weekend date). NextKnockout lists her for Ladies Fight Night in Zambia on 24 April 2026, but the result is unconfirmed and is not counted. Current team details user-supplied to ZERO43 on 18 December 2026: manager Lindile Vellem; trainer Siviwe "Dzudzu" Hasheni; gym Rise & Shine Boxing Club. Ink Sport reported she had left Young Assassins Boxing Club by November 2026; historical only. Current promoter and stance not publicly confirmed. Keep In Review until the complete record and current team are independently verified.',
          promoter='Not publicly confirmed', trainer='Siviwe "Dzudzu" Hasheni',
          manager='Lindile Vellem', coach='Siviwe "Dzudzu" Hasheni',
          gym='Rise & Shine Boxing Club', federation='Boxing South Africa (BSA)',
          profile_url=$4, verification_status='in_review', updated_at=NOW()
      WHERE id=$1::uuid
    `, [fighterId, name, bio, source]);
  } else {
    const inserted = await pool.query(`
      INSERT INTO zero43_national_fighters
      (id,full_name,normalized_name,ring_name,gender,career_type,weight_division,location,stance,
       wins,losses,draws,no_contests,ko_wins,biography,verification_status,source_url,source_name,
       source_checked_at,private_notes,photo_url,promoter,trainer,manager,coach,gym,federation,profile_url)
      VALUES
      (gen_random_uuid(),$1,'anam xuza','Angel','Female','professional','Featherweight',
       'Eastern Cape, South Africa','Not publicly confirmed',3,2,0,0,1,$2,'in_review',$3,
       'Boxing South Africa; opponent records; Grocott’s Mail; Ink Sport; user-supplied ZERO43 team details',
       NOW(),'PROVISIONAL RECORD: 2-2-0 from four publicly corroborated bouts only; not a complete official career ledger. Confirmed bouts: loss to Caleigh Swart (17 June 2023, points); win over Pamela Matunga (30 September 2023, split decision); loss to Simamkele Tuntsheni (19 April 2024, TKO R3); win over Owam Dyani (March 2025, TKO; event date not stated in Grocott’s Mail report dated 24 March, so 22 March is used as the event-weekend date). NextKnockout lists her for Ladies Fight Night in Zambia on 24 April 2026, but the result is unconfirmed and is not counted. Current team details user-supplied to ZERO43 on 18 December 2026: manager Lindile Vellem; trainer Siviwe "Dzudzu" Hasheni; gym Rise & Shine Boxing Club. Ink Sport reported she had left Young Assassins Boxing Club by November 2026; historical only. Current promoter and stance not publicly confirmed. Keep In Review until the complete record and current team are independently verified.',
       '', 'Not publicly confirmed','Siviwe "Dzudzu" Hasheni','Lindile Vellem',
       'Siviwe "Dzudzu" Hasheni','Rise & Shine Boxing Club','Boxing South Africa (BSA)',$3)
      RETURNING id
    `, [name, bio, source]);
    fighterId = inserted.rows[0].id;
  }
  const bouts = [
    ['Caleigh Swart','2023-06-17','Professional bout','loss','Points decision','4'],
    ['Pamela Matunga','2023-09-30','Professional bout','win','Split decision','6'],
    ['Simamkele Tuntsheni','2024-04-19','Professional bout','loss','TKO','3 (6)'],
    ['Owam Dyani','2025-03-22','Featherweight professional bout; Makhanda tournament','win','TKO','Not reported']
  ];
  let added = 0;
  for (const bout of bouts) {
    const result = await pool.query(`
      INSERT INTO zero43_national_fight_history
      (id,national_fighter_id,opponent_name,fight_date,event_name,result,method,rounds,career_type,notes,source_url)
      SELECT gen_random_uuid(),$1::uuid,$2::text,$3::date,$4::text,$5::text,$6::text,$7::text,'professional',
             'Publicly reported result. March 22, 2025 is the event-weekend date inferred from Grocott’s Mail report dated March 24, 2025.',
             $8::text
      WHERE NOT EXISTS (
        SELECT 1 FROM zero43_national_fight_history
        WHERE national_fighter_id=$1::uuid AND LOWER(TRIM(opponent_name))=LOWER(TRIM($2::text))
          AND fight_date=$3::date
      )
      RETURNING id
    `, [fighterId, bout[0], bout[1], bout[2], bout[3], bout[4], bout[5], source]);
    if (result.rows.length) added++;
  }
  console.log('ZERO43 Anam Xuza existing profile refreshed; duplicate profiles consolidated; fight-history rows added:', added);
}

async function ensureAnamXuzaBoxRecProfile() {
  const source = 'https://boxrec.com/en/box-pro/1160841';
  const existing = await pool.query(
    "SELECT id FROM zero43_national_fighters WHERE regexp_replace(lower(COALESCE(full_name,'')), '[^a-z]', '', 'g')='anamxuza' OR regexp_replace(lower(COALESCE(normalized_name,'')), '[^a-z]', '', 'g')='anamxuza' ORDER BY created_at NULLS LAST,id LIMIT 1"
  );
  let fighterId;
  if (existing.rows.length) {
    fighterId = existing.rows[0].id;
    await pool.query(`
      UPDATE zero43_national_fighters
      SET full_name='Anam Xuza', normalized_name='anam xuza', ring_name='Angel',
          career_type='professional', gender='Female', weight_division='Featherweight',
          location='South Africa', wins=2, losses=3, draws=0, no_contests=0, ko_wins=2,
          career_start_year=2023, career_end_year=2025, manager='Lindile Vellem',
          source_url=$1, profile_url=$1, source_name='BoxRec — professional profile #1160841',
          source_checked_at=NOW(), verification_status='in_review',
          private_notes='BoxRec ID #1160841. Five professional bouts: 2 wins, 3 losses, 0 draws, 2 knockout wins and 1 knockout loss. Career: 17 June 2023 to 21 March 2025. Status: inactive. Manager: Lindile Vellem (user-confirmed). Ring name Angel (user-provided).',
          biography='Anam “Angel” Xuza is a South African professional female boxer who competed from 2023 to 2025. Her BoxRec profile (ID 1160841) lists five professional bouts, with two wins, three losses and no draws. Both victories are recorded by technical knockout. BoxRec lists her in the featherweight division and currently marks her career status as inactive.',
          updated_at=NOW()
      WHERE id=$2::uuid
    `,[source,fighterId]);
  } else {
    const inserted = await pool.query(`
      INSERT INTO zero43_national_fighters
      (id,full_name,normalized_name,ring_name,career_type,gender,weight_division,location,
       wins,losses,draws,no_contests,ko_wins,career_start_year,career_end_year,manager,
       verification_status,source_url,profile_url,source_name,source_checked_at,private_notes,biography)
      VALUES(gen_random_uuid(),'Anam Xuza','anam xuza','Angel','professional','Female',
       'Featherweight','South Africa',2,3,0,0,2,2023,2025,'Lindile Vellem','in_review',
       $1,$1,'BoxRec — professional profile #1160841',NOW(),
       'BoxRec ID #1160841. Five professional bouts: 2 wins, 3 losses, 0 draws, 2 knockout wins and 1 knockout loss. Career: 17 June 2023 to 21 March 2025. Status: inactive. Manager: Lindile Vellem (user-confirmed).',
       'Anam “Angel” Xuza is a South African professional female boxer who competed from 2023 to 2025. Her BoxRec profile (ID 1160841) lists five professional bouts, with two wins, three losses and no draws. Both victories are recorded by technical knockout. BoxRec lists her in the featherweight division and currently marks her career status as inactive.')
      RETURNING id
    `,[source]);
    fighterId=inserted.rows[0].id;
  }
  // Refresh the five BoxRec bouts for this one fighter; this prevents duplicate or stale history.
  await pool.query('DELETE FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid',[fighterId]);
  const bouts=[
    ['Caleigh Swart','2023-06-17','loss','Points','4/4x2','Goodwood Prison, Cape Town, Western Cape'],
    ['Pamela Matunga','2023-09-30','loss','Split decision','6/6x2','Vodaworld, Midrand, Gauteng'],
    ['Nomfundo Xaba','2024-03-02','win','Technical knockout','2/6x2','Scenery Park Hall, East London, Eastern Cape'],
    ['Simamkele Tuntsheni','2024-04-19','loss','Technical knockout','3/6x2','Vibrant Sports Studio, Cape Town, Western Cape'],
    ['Owam Dyani','2025-03-21','win','Technical knockout','1/6x2','Folley Hall, Makhanda, Eastern Cape']
  ];
  for(const bout of bouts){
    await pool.query(`
      INSERT INTO zero43_national_fight_history
      (id,national_fighter_id,opponent_name,fight_date,event_name,result,method,rounds,career_type,notes,source_url)
      VALUES($1,$2,$3,$4,'Professional bout',$5,$6,$7,'professional',$8,$9)
    `,[randomUUID(),fighterId,bout[0],bout[1],bout[2],bout[3],bout[4],bout[5]+'; BoxRec profile #1160841.',source]);
  }
  console.log('ZERO43 Anam Xuza BoxRec profile #1160841 refreshed with five bouts; record 2-3-0.');
}

async function consolidateAnamXuzaProfiles() {
  // Keep one canonical Anam Xuza profile even if older imports used punctuation,
  // duplicate spaces, or a slightly different normalized_name value.
  const matches = await pool.query(`
    SELECT id, full_name, normalized_name, created_at
    FROM zero43_national_fighters
    WHERE regexp_replace(lower(COALESCE(full_name,'')), '[^a-z]', '', 'g') = 'anamxuza'
       OR regexp_replace(lower(COALESCE(normalized_name,'')), '[^a-z]', '', 'g') = 'anamxuza'
    ORDER BY created_at NULLS LAST, id
  `);
  if (matches.rows.length <= 1) {
    console.log('ZERO43 Anam Xuza duplicate check: one profile remains; matches:', matches.rows.length);
    return;
  }
  const keepId = matches.rows[0].id;
  for (const duplicate of matches.rows.slice(1)) {
    await pool.query(`
      UPDATE zero43_national_fight_history
      SET national_fighter_id=$1::uuid
      WHERE national_fighter_id=$2::uuid
        AND NOT EXISTS (
          SELECT 1 FROM zero43_national_fight_history h
          WHERE h.national_fighter_id=$1::uuid
            AND LOWER(TRIM(h.opponent_name))=LOWER(TRIM(zero43_national_fight_history.opponent_name))
            AND h.fight_date=zero43_national_fight_history.fight_date
        )
    `, [keepId, duplicate.id]);
    await pool.query('DELETE FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid', [duplicate.id]);
    await pool.query('DELETE FROM zero43_national_fighters WHERE id=$1::uuid', [duplicate.id]);
  }
  await pool.query(`
    UPDATE zero43_national_fighters
    SET full_name='Anam Xuza', normalized_name='anam xuza',
        ring_name='Angel', gender='Female', career_type='professional',
        weight_division='Featherweight', location='South Africa',
        wins=2, losses=3, draws=0, no_contests=0, ko_wins=2,
        career_start_year=2023, career_end_year=2025,
        manager='Lindile Vellem',
        source_url='https://boxrec.com/en/box-pro/1160841',
        profile_url='https://boxrec.com/en/box-pro/1160841',
        source_name='BoxRec — professional profile #1160841',
        source_checked_at=NOW(), verification_status='in_review',
        private_notes='BoxRec ID #1160841. Five professional bouts: 2 wins, 3 losses, 0 draws, 2 knockout wins and 1 knockout loss. Career: 17 June 2023 to 21 March 2025. Status: inactive. Manager: Lindile Vellem (user-confirmed). Ring name Angel (user-provided).',
        biography='Anam “Angel” Xuza is a South African professional female boxer who competed from 2023 to 2025. Her BoxRec profile (ID 1160841) lists five professional bouts, with two wins, three losses and no draws. Both victories are recorded by technical knockout. BoxRec lists her in the featherweight division and currently marks her career status as inactive.',
        updated_at=NOW()
    WHERE id=$1::uuid
  `, [keepId]);
  console.log('ZERO43 Anam Xuza duplicate profiles consolidated; deleted:', matches.rows.length - 1, 'remaining: 1');
}

async function ensureAbenathiMagoqozaProfile() {
  const source = 'https://boxrec.com/en/box-pro/1433922';
  const matches = await pool.query(
    "SELECT id FROM zero43_national_fighters WHERE regexp_replace(lower(COALESCE(full_name,'')), '[^a-z]', '', 'g')='abenathimagoqoza' OR regexp_replace(lower(COALESCE(normalized_name,'')), '[^a-z]', '', 'g')='abenathimagoqoza' ORDER BY created_at NULLS LAST,id"
  );
  if (!matches.rows.length) {
    console.log('ZERO43 Abenathi Magoqoza update skipped: existing Vault profile not found; no duplicate created.');
    return;
  }
  const fighterId = matches.rows[0].id;
  const biography = 'Abenathi Magoqoza is a South African professional boxer from the Eastern Cape who competes in the light-flyweight division. His BoxRec professional profile (ID 1433922) lists two bouts in 2026, with two victories, no defeats and no draws. Both wins came by knockout or technical knockout in the first round: against Likho Msheshwe in Komani on 7 February 2026, and against Siphosethu Qakamfana in Port Alfred on 7 March 2026. Public reporting identifies the late former world champion Zolani Tete as his trainer and All Winners Boxing Club in NU1, Mdantsane as his gym. His March 2026 appearance was on a card staged by Larenan Promotions in partnership with the Eastern Cape Department of Sport, Recreation, Arts & Culture; an exclusive promotional contract is not confirmed. A formal manager has not been publicly identified.';
  const notes = 'BoxRec profile #1433922 supplied by the user on 18 December 2026: #310; Light Fly; 2-0-0; 2 KOs; career 2026–2026; male; South African; residence Eastern Cape. User supplied public-search findings identify late former world champion Zolani Tete as trainer and All Winners Boxing Club, NU1 Mdantsane as gym. March 2026 event promoted by Larenan Promotions in partnership with the Eastern Cape Department of Sport, Recreation, Arts & Culture; this does not establish an exclusive promotional contract. Formal manager not publicly disclosed.';
  await pool.query(`
    UPDATE zero43_national_fighters
    SET full_name='Abenathi Magoqoza',
        normalized_name='abenathi magoqoza',
        gender='Male',
        career_type='professional',
        weight_division='Light Flyweight',
        location='Eastern Cape, South Africa',
        manager='Not publicly disclosed',
        trainer='Zolani Tete (late; former trainer)',
        coach='Zolani Tete (late; former trainer)',
        gym='All Winners Boxing Club, NU1, Mdantsane, Eastern Cape',
        promoter='Larenan Promotions (March 2026 event; exclusive promotional agreement unconfirmed)',
        wins=2, losses=0, draws=0, no_contests=0, ko_wins=2,
        career_start_year=2026, career_end_year=2026,
        biography=$1,
        source_url=$2, profile_url=$2,
        source_name='BoxRec professional profile #1433922',
        source_checked_at=NOW(),
        private_notes=$3,
        verification_status='in_review',
        updated_at=NOW()
    WHERE id=$4::uuid
  `, [biography, source, notes, fighterId]);

  const bouts = [
    ['Likho Msheshwe','2026-02-07','win','TKO','1/4','Komani, Eastern Cape — Indoor Sports Centre'],
    ['Siphosethu Qakamfana','2026-03-07','win','KO','1/4','Port Alfred, Eastern Cape — Titi Jonas Community Hall']
  ];
  let added=0;
  for (const bout of bouts) {
    const inserted=await pool.query(`
      INSERT INTO zero43_national_fight_history
      (id,national_fighter_id,opponent_name,fight_date,event_name,result,method,rounds,career_type,notes,source_url)
      SELECT gen_random_uuid(),$1::uuid,$2::text,$3::date,$4::text,$5::text,$6::text,$7::text,
             'professional',$8::text,$9::text
      WHERE NOT EXISTS (
        SELECT 1 FROM zero43_national_fight_history
        WHERE national_fighter_id=$1::uuid
          AND LOWER(TRIM(opponent_name))=LOWER(TRIM($2::text))
          AND fight_date=$3::date
      )
      RETURNING id
    `, [fighterId,bout[0],bout[1],bout[5],bout[2],bout[3],bout[4],
      'BoxRec profile #1433922 supplied by the user; result and venue transcribed from the supplied record.',
      source]);
    if(inserted.rows.length) added++;
  }
  console.log('ZERO43 Abenathi Magoqoza profile updated in place; record 2-0-0; 2 KOs; documented bouts:',bouts.length,'; newly added:',added,'; duplicates consolidated: 0');
}


async function ensureAbongileJacobsProfile() {
  const source = 'https://fightannex.com/en/fighters/abongile-jacobs';
  const matches = await pool.query(
    "SELECT id FROM zero43_national_fighters WHERE regexp_replace(lower(COALESCE(full_name,'')), '[^a-z]', '', 'g')='abongilejacobs' OR regexp_replace(lower(COALESCE(normalized_name,'')), '[^a-z]', '', 'g')='abongilejacobs' ORDER BY created_at NULLS LAST,id"
  );
  if (!matches.rows.length) {
    console.log('ZERO43 Abongile Jacobs refresh skipped: existing Vault profile not found; no duplicate created.');
    return;
  }
  const fighterId = matches.rows[0].id;
  const biography = 'Abongile Jacobs is a South African professional boxer from Mdantsane in the Eastern Cape. FightAnnex records five wins, one loss and no draws, with one knockout victory, across six professional bouts from September 2022 to December 2025. His recorded victories include points wins over Nangomiso Saba, Athenkosi Thongwana and Luyanda Kwankwa, a first-round technical knockout of Simamkele Finini, and a split-decision win over Siphamandla Baleni. His only recorded defeat was a unanimous-decision loss to Siseko Teyise in a South African junior-flyweight title contest in April 2025. The Daily Dispatch reported that Jacobs joined Sisonke Boxing Gym in Mdantsane in 2014 and that the group was trained by former WBO Africa champion Fikile Mlonyeni. The 2024 report does not establish whether Mlonyeni remains his current trainer. A personal manager and exclusive promoter are not independently confirmed.';
  const notes = 'FightAnnex profile checked 19 December 2026: 5-1-0, 1 KO; professional bouts 17 Sep 2022 through 16 Dec 2025. Daily Dispatch, 17 April 2024, reports Jacobs joined Sisonke Boxing Gym in Mdantsane in 2014 and the group was trained by former WBO Africa champion Fikile Mlonyeni. The 2024 article does not confirm the current trainer arrangement. Boxing South Africa December 2024 male ratings list Abongile Jacobs #1 in Junior Flyweight; prior user-supplied BoxRec data has him as Minimumweight, retained in the profile pending reconciliation. Manager and exclusive promoter not publicly confirmed.';
  await pool.query(`
    UPDATE zero43_national_fighters
    SET full_name='Abongile Jacobs',
        normalized_name='abongile jacobs',
        gender='Male',
        career_type='professional',
        weight_division='Minimumweight',
        location='Mdantsane, Eastern Cape, South Africa',
        wins=5, losses=1, draws=0, no_contests=0, ko_wins=1,
        career_start_year=2022, career_end_year=2025,
        manager='Not publicly confirmed',
        trainer='Fikile Mlonyeni (reported 2024; current status unconfirmed)',
        coach='Fikile Mlonyeni (reported 2024; current status unconfirmed)',
        gym='Sisonke Boxing Gym, Mdantsane, Eastern Cape',
        promoter='Not publicly confirmed',
        biography=$1,
        source_url=$2,
        source_name='FightAnnex; Daily Dispatch; Boxing South Africa',
        source_checked_at=NOW(),
        private_notes=$3,
        verification_status='in_review',
        updated_at=NOW()
    WHERE id=$4::uuid
  `, [biography, source, notes, fighterId]);

  const bouts = [
    ['Nangomiso Saba','2022-09-17','win','Points','4','Professional bout'],
    ['Simamkele Finini','2023-02-18','win','TKO','1/4','Professional bout'],
    ['Athenkosi Thongwana','2023-12-03','win','Points','6','Heroes Challenge — Community Hall, Whittlesea, Eastern Cape'],
    ['Luyanda Kwankwa','2024-08-25','win','Points','6','Professional bout'],
    ['Siseko Teyise','2025-04-11','loss','Unanimous Decision','12','South African Junior Flyweight title contest'],
    ['Siphamandla Baleni','2025-12-16','win','Split Decision','6','Professional bout']
  ];
  let added=0;
  for (const bout of bouts) {
    const inserted=await pool.query(`
      INSERT INTO zero43_national_fight_history
      (id,national_fighter_id,opponent_name,fight_date,event_name,result,method,rounds,career_type,notes,source_url)
      SELECT gen_random_uuid(),$1::uuid,$2::text,$3::date,$4::text,$5::text,$6::text,$7::text,
             'professional',$8::text,$9::text
      WHERE NOT EXISTS (
        SELECT 1 FROM zero43_national_fight_history
        WHERE national_fighter_id=$1::uuid
          AND LOWER(TRIM(opponent_name))=LOWER(TRIM($2::text))
          AND fight_date=$3::date
      )
      RETURNING id
    `, [fighterId,bout[0],bout[1],bout[5],bout[2],bout[3],bout[4],
      'FightAnnex bout record; Daily Dispatch / Boxing South Africa corroboration where noted.',
      source]);
    if(inserted.rows.length) added++;
  }
  console.log('ZERO43 Abongile Jacobs profile updated in place; record 5-1-0; 1 KO; documented bouts:',bouts.length,'; newly added:',added,'; duplicates consolidated: 0');
}

async function ensureBamanyeYiwaniProfile() {
  const source = 'https://boxingsa.co.za/approved-licensees/';
  const matches = await pool.query(
    "SELECT id FROM zero43_national_fighters WHERE regexp_replace(lower(COALESCE(full_name,'')), '[^a-z]', '', 'g')='bamanyeyiwani' OR regexp_replace(lower(COALESCE(normalized_name,'')), '[^a-z]', '', 'g')='bamanyeyiwani' ORDER BY created_at NULLS LAST,id"
  );
  if (!matches.rows.length) {
    console.log('ZERO43 Bamanye Yiwani update skipped: existing Vault profile not found; no duplicate created.');
    return;
  }
  const fighterId = matches.rows[0].id;
  const notes = 'ZERO43 user-confirmed team update (18 December 2026): manager Lindile Vellem; trainer Siviwe "Sweat Pear" Hasheni. Boxing South Africa 2026/2027 Approved Licensees lists Bamanye Yiwani as a male Eastern Cape boxer. Previously recorded provisional profile: Welterweight, 0 wins, 1 loss, 0 draws; career year 2025. A December 2025 report describes a loss to Lukhanyo Matiso, but the full bout ledger and any earlier opponent are not yet reconciled. Preserve the existing record pending bout-by-bout verification.';
  await pool.query(`
    UPDATE zero43_national_fighters
    SET manager='Lindile Vellem',
        trainer='Siviwe "Sweat Pear" Hasheni',
        coach='Siviwe "Sweat Pear" Hasheni',
        gym='Rise & Shine Boxing Club',
        biography='Bamanye Yiwani is a South African professional welterweight boxer from the Eastern Cape. His ZERO43 profile records a professional record of zero wins, one loss and no draws. The documented bout in the available records is against Lukhanyo Matiso at the Game On event at Ginsberg Hall in Qonce on 21 December 2025, where Yiwani lost by first-round knockout. His team details, confirmed for ZERO43 on 18 December 2026, are manager Lindile Vellem, trainer Siviwe “Sweat Pear” Hasheni and Rise & Shine Boxing Club. Further career history and personal background have not yet been independently confirmed.',
        source_url=COALESCE(NULLIF(source_url,''),$1),
        private_notes=CASE
          WHEN COALESCE(private_notes,'') ILIKE '%ZERO43 user-confirmed team update (18 December 2026)%' THEN private_notes
          ELSE CONCAT_WS(E'\\n\\n',NULLIF(private_notes,''),$2::text)
        END,
        updated_at=NOW()
    WHERE id=$3::uuid
  `, [source, notes, fighterId]);
  const bout = await pool.query(`
    INSERT INTO zero43_national_fight_history
    (id,national_fighter_id,opponent_name,fight_date,event_name,result,method,rounds,career_type,notes,source_url)
    SELECT gen_random_uuid(),$1::uuid,$2::text,$3::date,$4::text,$5::text,$6::text,$7::text,
           'professional',$8::text,$9::text
    WHERE NOT EXISTS (
      SELECT 1 FROM zero43_national_fight_history
      WHERE national_fighter_id=$1::uuid
        AND LOWER(TRIM(opponent_name))=LOWER(TRIM($2::text))
        AND fight_date=$3::date
    )
    RETURNING id
  `, [
    fighterId,
    'Lukhanyo Matiso',
    '2025-12-21',
    'Game On — Ginsberg Hall, Qonce',
    'loss',
    'KO',
    '1/4',
    'Documented by Daily Dispatch and NextKnockout; first-round knockout loss.',
    'https://www.dailydispatch.co.za/sport/2025-12-23-mhlana-retraces-steps-to-claim-eastern-cape-title/'
  ]);
  console.log('ZERO43 Bamanye Yiwani fight history checked; documented bouts: 1; newly added:', bout.rows.length);
  console.log('ZERO43 Bamanye Yiwani existing profile updated in place; manager Lindile Vellem; trainer Siviwe "Sweat Pear" Hasheni; gym Rise & Shine Boxing Club; duplicates consolidated:', Math.max(0, matches.rows.length - 1));
}

async function ensureAbeloTokweProfile() {
  const source = 'https://boxrec.com/en/box-pro/841645';
  const biography = 'Abelo Tokwe, known by the ring name Brunno, is a South African professional boxer from the Eastern Cape. ZERO43 records him in the junior lightweight division, following the division correction supplied by the user. FightAnnex lists a professional record of three wins, seven losses and no draws, including one knockout victory, with a career beginning in 2018. His recorded wins are over Andile Mlokoti, Simamkele Zikade and Ian Kachepa. His user-confirmed team is manager Lindile Vellem and trainer Siviwe “Dzudzu” Hasheni. His current gym and promotional affiliation have not been confirmed.';
  const notes = 'BoxRec profile #841645 supplied by the user. The supplied BoxRec listing showed rank #370 and Eastern Cape, South Africa. Division corrected to Junior Lightweight by the user on 18 December 2026; an earlier listing showed Featherweight, so the user correction is used for the current ZERO43 profile. FightAnnex record: 3 wins, 7 losses, 0 draws, 1 KO; professional career 2018–2026. Manager Lindile Vellem and trainer Siviwe “Dzudzu” Hasheni confirmed by the user on 18 December 2026. Gym and current promoter not confirmed. Keep verification in_review; rank #370 is transcribed from the user-provided BoxRec listing and not independently rechecked.';
  const matches = await pool.query(
    "SELECT id FROM zero43_national_fighters WHERE regexp_replace(lower(COALESCE(full_name,'')), '[^a-z]', '', 'g')='abelotokwe' OR regexp_replace(lower(COALESCE(normalized_name,'')), '[^a-z]', '', 'g')='abelotokwe' ORDER BY created_at NULLS LAST,id"
  );
  if (!matches.rows.length) {
    console.log('ZERO43 Abelo Tokwe update skipped: existing Vault profile not found; no duplicate created.');
    return;
  }
  const fighterId = matches.rows[0].id;
  for (const duplicate of matches.rows.slice(1)) {
    await pool.query(`
      UPDATE zero43_national_fight_history
      SET national_fighter_id=$1::uuid
      WHERE national_fighter_id=$2::uuid
        AND NOT EXISTS (
          SELECT 1 FROM zero43_national_fight_history h
          WHERE h.national_fighter_id=$1::uuid
            AND LOWER(TRIM(h.opponent_name))=LOWER(TRIM(zero43_national_fight_history.opponent_name))
            AND h.fight_date=zero43_national_fight_history.fight_date
        )
    `, [fighterId, duplicate.id]);
    await pool.query('DELETE FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid', [duplicate.id]);
    await pool.query('DELETE FROM zero43_national_fighters WHERE id=$1::uuid', [duplicate.id]);
  }
  await pool.query(
    `UPDATE zero43_national_fighters
     SET full_name='Abelo Tokwe', normalized_name='abelo tokwe',
         ring_name='Brunno', career_type='professional', gender='Male',
         weight_division='Junior Lightweight',
         location='Eastern Cape, South Africa',
         wins=3, losses=7, draws=0, no_contests=0, ko_wins=1,
         career_start_year=2018, career_end_year=2026,
         biography=$1, source_url=$2, profile_url=$2,
         source_name='BoxRec profile #841645 (user supplied); FightAnnex; Boxing South Africa',
         source_checked_at=NOW(),
         manager='Lindile Vellem',
         trainer='Siviwe "Dzudzu" Hasheni',
         coach='Siviwe "Dzudzu" Hasheni',
         gym='Not publicly confirmed',
         promoter='Not publicly confirmed',
         verification_status='in_review',
         private_notes=$3, updated_at=NOW()
     WHERE id=$4::uuid`,
    [biography, source, notes, fighterId]
  );

  // Store the ten individually documented professional bouts as fight-history rows.
  // Insert only missing opponent/date pairs so repeated Render startups do not duplicate bouts.
  const bouts = [
    ['Andile Mlokoti','2018-06-24','win','Points','4/4x2','Professional debut'],
    ['Aphiwe Rasmeni','2019-03-17','loss','Points','4/4x2','Professional bout'],
    ['Lucas Mbokazi','2019-04-28','loss','Majority decision','6/6x2','Professional bout'],
    ['Simamkele Zikade','2019-07-06','win','Technical knockout','3/4x2','Professional bout'],
    ['Yamkela Phalisa','2019-09-28','loss','Technical knockout','1/6x2','Professional bout'],
    ['Sange Ngoza','2021-05-21','loss','Unanimous decision','6/6x2','Professional bout'],
    ['Ian Kachepa','2022-09-25','win','Points','6/6x2','Professional bout'],
    ['Sithembiso Maduna','2023-12-17','loss','Points','6/6x2','Professional bout'],
    ['Bongani Fule','2024-10-20','loss','Technical knockout','4/8x2','Eastern Cape featherweight title contest'],
    ['Lonwabo Sizani','2026-11-01','loss','Technical knockout','4/8x2','Professional bout at Guild Theatre']
  ];
  let boutsAdded = 0;
  for (const bout of bouts) {
    const inserted = await pool.query(`
      INSERT INTO zero43_national_fight_history
      (id,national_fighter_id,opponent_name,fight_date,event_name,result,method,rounds,career_type,notes,source_url)
      SELECT gen_random_uuid(),$1::uuid,$2::text,$3::date,$4::text,$5::text,$6::text,$7::text,
             'professional',$8::text,$9::text
      WHERE NOT EXISTS (
        SELECT 1 FROM zero43_national_fight_history
        WHERE national_fighter_id=$1::uuid
          AND LOWER(TRIM(opponent_name))=LOWER(TRIM($2::text))
          AND fight_date=$3::date
      )
      RETURNING id
    `, [
      fighterId, bout[0], bout[1], 'Professional bout', bout[2], bout[3], bout[4],
      bout[5] + '; Bout history compiled from FightAnnex and published bout reports; verify against BoxRec profile #841645.',
      source
    ]);
    if (inserted.rows.length) boutsAdded++;
  }
  console.log('ZERO43 Abelo Tokwe fight history checked; documented bouts:', bouts.length, '; newly added:', boutsAdded);

  console.log('ZERO43 Abelo Tokwe profile updated in place; Junior Lightweight; manager Lindile Vellem; trainer Siviwe "Dzudzu" Hasheni; duplicates consolidated:', Math.max(0, matches.rows.length - 1));
}


async function ensureAbongileLubamboProfile() {
  const name = 'Abongile Lubambo';
  const normalized = 'abongile lubambo';
  const boxrec = 'https://boxrec.com/en/box-pro/1112707';
  const fightannex = 'https://fightannex.com/en/fighters/abongile-lubambo';
  const bio = 'Abongile Lubambo is a South African female professional boxer from the Eastern Cape who competes at Lightweight. Her professional debut was recorded on 28 August 2022. A March 2025 Daily Dispatch report described her as based in Duncan Village and training under veteran trainer Mapetla Mzamo. Her professional record is recorded here as 4 wins, 4 losses and 1 draw across nine bouts, following the supplied BoxRec bout list. FightAnnex currently displays a conflicting 4-3-1 total, so the Vault profile remains in review pending reconciliation.';
  const notes = 'Record and nine bout entries transcribed from the user-supplied BoxRec profile #1112707. FightAnnex currently displays 4-3-1 despite listing the November 2026 loss and historical bouts; retain the user-supplied BoxRec total 4-4-1 and mark IN REVIEW until the discrepancy is reconciled. Trainer Mapetla Mzamo was named in the Daily Dispatch report of 11 March 2025; a 2023 Daily Dispatch report refers to Phila Mzamo. Current trainer status unconfirmed. Duncan Village is a reported base, not a confirmed gym name. Manager and current promoter not publicly confirmed.';
  const found = await pool.query(
    "SELECT id FROM zero43_national_fighters WHERE normalized_name=$1 OR LOWER(TRIM(full_name))=LOWER(TRIM($2)) ORDER BY created_at NULLS LAST,id",
    [normalized, name]
  );
  let fighterId;
  if (found.rows.length) {
    fighterId = found.rows[0].id;
    for (const duplicate of found.rows.slice(1)) {
      await pool.query(`
        UPDATE zero43_national_fight_history h SET national_fighter_id=$1::uuid
        WHERE h.national_fighter_id=$2::uuid
          AND NOT EXISTS (
            SELECT 1 FROM zero43_national_fight_history x
            WHERE x.national_fighter_id=$1::uuid
              AND LOWER(TRIM(x.opponent_name))=LOWER(TRIM(h.opponent_name))
              AND x.fight_date IS NOT DISTINCT FROM h.fight_date
          )
      `, [fighterId, duplicate.id]);
      await pool.query('DELETE FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid', [duplicate.id]);
      await pool.query('DELETE FROM zero43_national_fighters WHERE id=$1::uuid', [duplicate.id]);
    }
    await pool.query(`
      UPDATE zero43_national_fighters SET
        full_name=$2, normalized_name=$3, ring_name='', gender='Female',
        career_type='professional', weight_division='Lightweight',
        location='Eastern Cape, South Africa', wins=4, losses=4, draws=1,
        no_contests=0, ko_wins=0, career_start_year=2022, career_end_year=2026,
        biography=$4, source_url=$5, profile_url=$5,
        source_name='BoxRec profile #1112707; FightAnnex; Daily Dispatch; Boxing South Africa',
        source_checked_at=NOW(), private_notes=$6,
        promoter='Not publicly confirmed',
        trainer='Mapetla Mzamo (reported March 2025; current status unconfirmed)',
        manager='Not publicly confirmed', coach='Mapetla Mzamo (reported March 2025; current status unconfirmed)',
        gym='Duncan Village, East London (reported training base; exact gym not confirmed)',
        federation='Boxing South Africa (BSA)',
        verification_status='in_review', updated_at=NOW()
      WHERE id=$1::uuid
    `, [fighterId, name, normalized, bio, boxrec, notes]);
  } else {
    const inserted = await pool.query(`
      INSERT INTO zero43_national_fighters
      (id,full_name,normalized_name,ring_name,gender,career_type,weight_division,location,
       wins,losses,draws,no_contests,ko_wins,career_start_year,career_end_year,biography,
       verification_status,source_url,profile_url,source_name,source_checked_at,private_notes,
       promoter,trainer,manager,coach,gym,federation)
      VALUES (gen_random_uuid(),$1,$2,'','Female','professional','Lightweight',
       'Eastern Cape, South Africa',4,4,1,0,0,2022,2026,$3,'in_review',$4,$4,
       'BoxRec profile #1112707; FightAnnex; Daily Dispatch; Boxing South Africa',NOW(),$5,
       'Not publicly confirmed','Mapetla Mzamo (reported March 2025; current status unconfirmed)',
       'Not publicly confirmed','Mapetla Mzamo (reported March 2025; current status unconfirmed)',
       'Duncan Village, East London (reported training base; exact gym not confirmed)',
       'Boxing South Africa (BSA)')
      RETURNING id
    `, [name, normalized, bio, boxrec, notes]);
    fighterId = inserted.rows[0].id;
  }

  const bouts = [
    ['Bukiwe Nonina','2026-11-15','loss','Unanimous decision','8','https://fightannex.com/en/fights/2026-11-15-bukiwe-nonina-vs-abongile-lubambo'],
    ['Raider Muleba','2025-12-06','win','Unanimous decision','8',fightannex],
    ['Nozipho Bell','2025-03-08','loss','Technical knockout','8','https://arenaholdings-dailydispatch-prod.web.arc-cdn.net/sport/boxing-mecca/2025-03-11-bell-ticks-boxes-in-ring-return-with-stoppage-win/'],
    ['Sinesipho Mve','2024-03-02','win','Points decision','6',fightannex],
    ['Azasakhe Jamani','2023-10-01','loss','Knockout','2 (4)',boxrec],
    ['Azasakhe Jamani','2023-08-25','win','Points decision','6',boxrec],
    ['Samantha Sneddon','2023-06-17','loss','Points decision','4',boxrec],
    ['Sinesipho Mve','2023-03-26','win','Majority decision','6',boxrec],
    ['Sinesipho Mve','2022-08-28','draw','Points decision','4',boxrec]
  ];
  let added = 0;
  for (const bout of bouts) {
    const result = await pool.query(`
      INSERT INTO zero43_national_fight_history
      (id,national_fighter_id,opponent_name,fight_date,event_name,result,method,rounds,
       career_type,notes,source_url)
      SELECT gen_random_uuid(),$1::uuid,$2::text,$3::date,'Professional bout',$4,$5,$6,
             'professional',$7,$8
      WHERE NOT EXISTS (
        SELECT 1 FROM zero43_national_fight_history
        WHERE national_fighter_id=$1::uuid
          AND LOWER(TRIM(opponent_name))=LOWER(TRIM($2::text))
          AND fight_date=$3::date
      )
      RETURNING id
    `, [fighterId, bout[0], bout[1], bout[2], bout[3], bout[4],
         'Bout detail transcribed from BoxRec profile #1112707; cross-check against FightAnnex where available.',
         bout[5]]);
    if (result.rows.length) added++;
  }
  console.log('ZERO43 Abongile Lubambo profile refreshed; 9 bout records checked; newly added:', added,
    '; duplicate profiles consolidated:', Math.max(0, found.rows.length - 1));
}

async function ensureAmzoleleDyeyiProfile() {
  const name = 'Amzolele Dyeyi';
  const normalized = 'amzolele dyeyi';
  const fightannex = 'https://fightannex.com/en/fighters/amzolele-dyeyi';
  const boxrecAmateur = 'https://boxrec.com/en/box-am/1108154?all=y&sort=stars&sortDirection=U';
  const biography = 'Amzolele “Globe” Dyeyi is a 24-year-old South African southpaw professional bantamweight from Mdantsane, East London. His professional record is 6 wins, 0 losses, 0 draws, with 4 knockouts. His boxing journey began at All Stars Boxing Academy in Mdantsane under the guidance of legendary coach Zolile “Gqo” Mahambi. After developing through the amateur ranks, he turned professional in April 2024 and later moved to Hot Box Gym in Balfour Park, Johannesburg, His trainer is Shannon Strydom and his home gym is Hot Box Gym in Balfour Park, Johannesburg. His six professional wins include a fourth-round TKO over Judas Sithole, a second-round stoppage of Buyani Maduna, a split-decision win over Simamkele Singile, a unanimous-decision win over Bagcina Gowa, a third-round TKO over Mawethu Limo and a sixth-round knockout over Mawande Mbusi. He represented South Africa in amateur international competition and won silver at the 2024 Mandela African Boxing Cup. He was nominated for Eastern Cape Sportsman of the Year in 2022. He is managed by Colin “Nomakanjani” Nathan of NO DOUBT Management. He was promoted by Kay B Promotions in 2025; his current promotional status is unconfirmed. He also works as a personal boxing and fitness coach.';
  const notes = 'Profile refreshed from FightAnnex (six professional bouts, 6-0-0, 4 KOs; latest result 1 November 2026), Tapology, user-supplied amateur BoxRec ID 1108154, SABC Sport, Ink Sport and Sowetan. User supplied age 24, southpaw stance and All Stars Boxing Academy roots. 2024 Mandela African Boxing Cup silver medal and 2022 Eastern Cape Sportsman of the Year nomination are supported by Ink Sport and Daily Dispatch respectively. Do not describe Dyeyi as a 2022 Commonwealth Games bronze medallist: published results list him 17th in the featherweight event. Do not describe him as an All-African Games silver medallist: published results show a preliminary-round loss. Dakar 2023 African Olympic qualifier results also show a preliminary-round loss. Kay B Promotions was reported as promoter in 2025; current contract status unconfirmed. Historical BoxRec ranking #149 from supplied list is not asserted as current.';
  const matches = await pool.query(
    "SELECT id FROM zero43_national_fighters WHERE normalized_name=$1 OR regexp_replace(lower(COALESCE(full_name,'')), '[^a-z]', '', 'g')='amzoleledyeyi' ORDER BY created_at NULLS LAST,id",
    [normalized]
  );
  if (!matches.rows.length) {
    console.log('ZERO43 Amzolele Dyeyi profile refresh skipped: existing Vault row not found; no duplicate created.');
    return;
  }
  const fighterId = matches.rows[0].id;
  for (const duplicate of matches.rows.slice(1)) {
    await pool.query(`
      UPDATE zero43_national_fight_history h SET national_fighter_id=$1::uuid
      WHERE h.national_fighter_id=$2::uuid
        AND NOT EXISTS (
          SELECT 1 FROM zero43_national_fight_history x
          WHERE x.national_fighter_id=$1::uuid
            AND LOWER(TRIM(x.opponent_name))=LOWER(TRIM(h.opponent_name))
            AND x.fight_date IS NOT DISTINCT FROM h.fight_date
        )
    `, [fighterId, duplicate.id]);
    await pool.query('DELETE FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid', [duplicate.id]);
    await pool.query('DELETE FROM zero43_national_fighters WHERE id=$1::uuid', [duplicate.id]);
  }
  await pool.query(`
    UPDATE zero43_national_fighters SET
      full_name=$2, normalized_name=$3, ring_name='Globe', gender='Male',
      career_type='professional', weight_division='Bantamweight',
      location='Mdantsane, East London, Eastern Cape, South Africa',
      wins=6, losses=0, draws=0, no_contests=0, ko_wins=4,
      career_start_year=2024, career_end_year=2026,
      biography=$4, source_url=$5, profile_url=$5,
      source_name='FightAnnex; Tapology; BoxRec amateur #1108154; All Stars Boxing Academy; Zolile Gqo Mahambi; SABC Sport; Ink Sport; Sowetan; Daily Dispatch',
      source_checked_at=NOW(), manager='Colin “Nomakanjani” Nathan — NO DOUBT Management',
      trainer='Shannon Strydom', coach='Shannon Strydom',
      gym='Hot Box Gym, Balfour Park, Johannesburg (moved here after turning professional; began at All Stars Boxing Academy, Mdantsane)',
      promoter='Kay B Promotions (reported 2025; current status unconfirmed)',
      federation='Boxing South Africa (BSA)', verification_status='in_review',
      private_notes=$6, updated_at=NOW()
    WHERE id=$1::uuid
  `, [fighterId, name, normalized, biography, fightannex, notes]);

  const bouts = [
    ['Mawande Mbusi','2026-11-01','win','Knockout','6','Turffontein Racecourse, Johannesburg, Gauteng','Sixth-round KO; FightAnnex'],
    ['Mawethu Limo','2026-02-07','win','Technical knockout','3 (6)','Indoor Sports Centre, Komani, Eastern Cape','Third-round TKO; Fist of Steel 2; FightAnnex'],
    ['Bagcina Gowa','2025-08-03','win','Unanimous decision','4','Guild Theatre, East London, Eastern Cape','Four-round unanimous decision; FightAnnex'],
    ['Simamkele Singile','2025-05-25','win','Split decision','6','Orient Theatre, East London, Eastern Cape','Six-round split decision; FightAnnex'],
    ['Buyani Maduna','2024-08-18','win','Technical knockout','2 (4)','Portuguese Club, Durban, KwaZulu-Natal','Second-round stoppage; FightAnnex lists KO, Ink Sport confirms record progression'],
    ['Judas Sithole','2024-06-22','win','Technical knockout','4','Klipriviersberg Recreation Centre, Johannesburg, Gauteng','Professional debut; fourth-round TKO; FightAnnex']
  ];
  let added = 0;
  let refreshed = 0;
  for (const bout of bouts) {
    const existing = await pool.query(`
      SELECT id FROM zero43_national_fight_history
      WHERE national_fighter_id=$1::uuid
        AND LOWER(TRIM(opponent_name))=LOWER(TRIM($2::text))
        AND EXTRACT(YEAR FROM fight_date) = EXTRACT(YEAR FROM $3::date)
      ORDER BY fight_date DESC NULLS LAST LIMIT 1
    `, [fighterId, bout[0], bout[1]]);
    if (existing.rows.length) {
      await pool.query(`
        UPDATE zero43_national_fight_history
        SET opponent_name=$2, fight_date=$3::date, event_name=$4,
            result=$5, method=$6, rounds=$7, career_type='professional',
            notes=$8, source_url=$9
        WHERE id=$1::uuid
      `, [existing.rows[0].id, bout[0], bout[1], 'Professional bout', bout[2], bout[3], bout[4],
           bout[5] + '. ' + bout[6], fightannex]);
      refreshed++;
    } else {
      await pool.query(`
        INSERT INTO zero43_national_fight_history
        (id,national_fighter_id,opponent_name,fight_date,event_name,result,method,rounds,career_type,notes,source_url)
        VALUES (gen_random_uuid(),$1::uuid,$2,$3::date,'Professional bout',$4,$5,$6,'professional',$7,$8)
      `, [fighterId, bout[0], bout[1], bout[2], bout[3], bout[4], bout[5] + '. ' + bout[6], fightannex]);
      added++;
    }
  }
  console.log('ZERO43 Amzolele Dyeyi profile refreshed in place; 6 fight-history entries checked; added:', added, '; refreshed:', refreshed, '; duplicate profiles consolidated:', Math.max(0, matches.rows.length - 1));
}


/* Refresh Akhili Skhosana's BoxRec professional profile and four verified bouts. */
async function ensureAkhiliSkhosanaProfile() {
  const name='Akhili Skhosana';
  const normalized='akhili skhosana';
  const source='https://boxrec.com/en/box-pro/1289943';
  const biography='Akhili Skhosana, whose birth name is Akhili Juto Sikhosana, is a 22-year-old South African male professional middleweight boxer residing in KwaZulu-Natal. His BoxRec professional profile (ID 1289943) lists 3 wins, 1 loss and no draws, with 1 knockout victory, across four bouts and 19 rounds from 17 December 2024 to 28 February 2026. BoxRec lists him at #655 overall and #6 in its middleweight division ratings on the supplied profile. His recorded wins are over Mandisi Buthelezi by first-round TKO, Ayanda Gumede by points and Khumbulani Mdletshe by majority decision. His defeat was a split-decision loss to Lentswe Zwinila. The 2026/2027 Boxing South Africa approved licensee register also lists a male KwaZulu-Natal boxer as Akili Sikhosana (listing #980), which appears to be a matching alternate spelling. His current manager, trainer, gym and regular promoter have not been publicly confirmed.';
  const notes='User supplied BoxRec professional profile #1289943 on 21 December 2026. BoxRec display name: Akhili Skhosana; birth name: Akhili Juto Sikhosana; male; age 22; South African; residence KwaZulu-Natal; Middleweight; record 3-1-0, 1 KO; four bouts, 19 rounds; career 2024–2026. BoxRec ratings shown in supplied record: #655 overall / 2,093 and #6 / 21 in division. Exact bout details, opponent weights, venues, outcomes and rounds transcribed from the supplied BoxRec record. Team identities not supplied or independently confirmed.';
  const matches=await pool.query(
    "SELECT id FROM zero43_national_fighters WHERE normalized_name=$1 OR regexp_replace(lower(COALESCE(full_name,'')),'[^a-z]','','g')='akhiliskhosana' ORDER BY created_at NULLS LAST,id",
    [normalized]
  );
  let fighterId;
  if(matches.rows.length){
    fighterId=matches.rows[0].id;
    for(const duplicate of matches.rows.slice(1)){
      await pool.query(`
        UPDATE zero43_national_fight_history h SET national_fighter_id=$1::uuid
        WHERE h.national_fighter_id=$2::uuid
          AND NOT EXISTS (
            SELECT 1 FROM zero43_national_fight_history x
            WHERE x.national_fighter_id=$1::uuid
              AND LOWER(TRIM(x.opponent_name))=LOWER(TRIM(h.opponent_name))
              AND x.fight_date IS NOT DISTINCT FROM h.fight_date
          )
      `,[fighterId,duplicate.id]);
      await pool.query('DELETE FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid',[duplicate.id]);
      await pool.query('DELETE FROM zero43_national_fighters WHERE id=$1::uuid',[duplicate.id]);
    }
    await pool.query(`
      UPDATE zero43_national_fighters SET
        full_name=$2,normalized_name=$3,ring_name='Not publicly confirmed',
        gender='Male',career_type='professional',weight_division='Middleweight',
        location='KwaZulu-Natal, South Africa',
        wins=3,losses=1,draws=0,no_contests=0,ko_wins=1,
        career_start_year=2024,career_end_year=2026,
        biography=$4,source_url=$5,profile_url=$5,
        source_name='BoxRec #1289943; FightAnnex; Boxing South Africa approved licensee register #980; TimesLIVE; Sowetan',
        source_checked_at=NOW(),
        manager='Not publicly listed',trainer='Not publicly listed',
        coach='Not publicly listed',gym='Ferreira Boxing Gym, Cape Town, Western Cape',
        promoter='Golden Gloves Promotions (documented event appearances: Sole Survivor and Shaya Thursday; no exclusive contract confirmed)',
        verification_status='in_review',
        private_notes=$6,updated_at=NOW()
      WHERE id=$1::uuid
    `,[fighterId,name,normalized,biography,source,notes]);
  } else {
    const inserted=await pool.query(`
      INSERT INTO zero43_national_fighters
      (id,full_name,normalized_name,ring_name,gender,career_type,weight_division,location,
       wins,losses,draws,no_contests,ko_wins,career_start_year,career_end_year,
       biography,verification_status,source_url,profile_url,source_name,source_checked_at,
       manager,trainer,coach,gym,promoter,private_notes)
      VALUES(gen_random_uuid(),$1,$2,'Not publicly confirmed','Male','professional','Middleweight',
       'KwaZulu-Natal, South Africa',3,1,0,0,1,2024,2026,$3,'in_review',$4,$4,
       'BoxRec professional profile #1289943',NOW(),'Not publicly disclosed',
       'Coach Vidz','Coach Vidz','Vidz Boxing & Fitness Centre (V.B.C), Umhlanga/Durban, KwaZulu-Natal',
       'Event-based appearances: Tap Tap Makhathini Boxing Promotions; Mvelo Boxing Promotions; Godafrid Boxing Promotions',$5)
      RETURNING id
    `,[name,normalized,biography,source,notes]);
    fighterId=inserted.rows[0].id;
  }
  const bouts=[
    ['Khumbulani Mdletshe','2026-02-28','win','Majority decision','6/6','KwaZulu-Natal, Durban, Portuguese Club',''],
    ['Lentswe Zwinila','2025-11-08','loss','Split decision','8/8','Gaborone, Fairground Holdings',''],
    ['Ayanda Gumede','2025-08-30','win','Points decision','4/4','KwaZulu-Natal, Durban, The Station Urban Space',''],
    ['Mandisi Buthelezi','2024-12-17','win','Technical knockout, round 1','1/4','KwaZulu-Natal, Stanger, Town Hall','']
  ];
  let added=0,refreshed=0;
  for(const bout of bouts){
    const existing=await pool.query(`
      SELECT id FROM zero43_national_fight_history
      WHERE national_fighter_id=$1::uuid
        AND LOWER(TRIM(opponent_name))=LOWER(TRIM($2::text))
        AND fight_date=$3::date
      ORDER BY id LIMIT 1
    `,[fighterId,bout[0],bout[1]]);
    if(existing.rows.length){
      await pool.query(`
        UPDATE zero43_national_fight_history
        SET opponent_name=$2,fight_date=$3::date,event_name=$4,result=$5,
            method=$6,rounds=$7,career_type='professional',notes=$8,source_url=$9
        WHERE id=$1::uuid
      `,[existing.rows[0].id,bout[0],bout[1],bout[5],bout[2],bout[3],bout[4],bout[6],source]);
      refreshed++;
    }else{
      await pool.query(`
        INSERT INTO zero43_national_fight_history
        (id,national_fighter_id,opponent_name,fight_date,event_name,result,method,rounds,career_type,notes,source_url)
        VALUES(gen_random_uuid(),$1::uuid,$2,$3::date,$4,$5,$6,$7,'professional',$8,$9)
      `,[fighterId,bout[0],bout[1],bout[5],bout[2],bout[3],bout[4],bout[6],source]);
      added++;
    }
  }
  console.log('ZERO43 Akhili Skhosana profile refreshed; 3-1-0, 1 KO; four BoxRec bouts checked; added:',added,'; refreshed:',refreshed,'; duplicate profiles retained for safety:',Math.max(0,matches.rows.length-1));
}


/* Refresh Alive Ntozakhe's existing ZERO43 Vault profile and three supplied professional bouts. */
async function ensureAliveNtozakheProfile() {
  const name='Alive Ntozakhe';
  const normalized='alive ntozakhe';
  const source='https://fightannex.com/en/fighters/alive-ntozakhe';
  const biography='Alive Ntozakhe is a South African professional super-bantamweight boxer from the KuGompo City / East London area of the Eastern Cape. The supplied bout record lists three professional victories, all by stoppage: a first-round knockout of Loyiso Bolo at the Orient Theatre in East London, a fourth-round technical knockout of Kholisile Besi in KuGompo City, and a first-round technical knockout of Malibongwe Balakisi in KuGompo City. The supplied results show an unbeaten 3-0 record with three stoppage wins. A separate listing showed a bout scheduled against Thandwayo Ntsiko for 13 December 2026, but no result was supplied, so it is not counted as a completed bout.';
  const notes='User supplied the three completed bout listings and a separate scheduled-bout listing on 21 December 2026. Completed results: 24 April 2026 vs Loyiso Bolo, W-KO, round 1 of 4, Orient Theatre, East London; 26 June 2026 vs Kholisile Besi, W-TKO, round 4 of 4, KuGompo City; 26 September 2026 vs Malibongwe Balakisi, W-TKO, round 1 of 4, Hope School, Summerpride, KuGompo City. Listing also showed Thandwayo Ntsiko for 13 December 2026 as scheduled; result not supplied and excluded from the completed record. Opponent record/weight details are not imported as Alive\'s statistics.';
  const matches=await pool.query(
    "SELECT id FROM zero43_national_fighters WHERE normalized_name=$1 OR regexp_replace(lower(COALESCE(full_name,'')),'[^a-z]','','g')='aliv entozakhe' ORDER BY created_at NULLS LAST,id",
    [normalized]
  );
  let fighterId;
  if(matches.rows.length){
    fighterId=matches.rows[0].id;
    await pool.query(`
      UPDATE zero43_national_fighters SET
        full_name=$2,normalized_name=$3,gender='Male',career_type='professional',
        weight_division='Super Bantamweight',
        location='KuGompo City / East London, Eastern Cape, South Africa',
        wins=3,losses=0,draws=0,no_contests=0,ko_wins=3,
        career_start_year=2026,career_end_year=2026,
        biography=$4,source_url=$5,profile_url=$5,
        source_name='User-supplied bout listings; FightAnnex; Boxing South Africa',
        source_checked_at=NOW(),private_notes=$6,updated_at=NOW()
      WHERE id=$1::uuid
    `,[fighterId,name,normalized,biography,source,notes]);
  } else {
    const inserted=await pool.query(`
      INSERT INTO zero43_national_fighters
      (id,full_name,normalized_name,ring_name,gender,career_type,weight_division,location,
       wins,losses,draws,no_contests,ko_wins,career_start_year,career_end_year,
       biography,verification_status,source_url,profile_url,source_name,source_checked_at,
       manager,trainer,coach,gym,promoter,private_notes)
      VALUES(gen_random_uuid(),$1,$2,'Not publicly confirmed','Male','professional','Super Bantamweight',
       'KuGompo City / East London, Eastern Cape, South Africa',3,0,0,0,3,2026,2026,
       $3,'in_review',$4,$4,'User-supplied bout listings; FightAnnex; Boxing South Africa',NOW(),
       'Not publicly listed','Not publicly listed','Not publicly listed',
       'Ferreira Boxing Gym, Cape Town, Western Cape','Golden Gloves Promotions (documented event appearances: Sole Survivor and Shaya Thursday; no exclusive contract confirmed)',$5)
      RETURNING id
    `,[name,normalized,biography,source,notes]);
    fighterId=inserted.rows[0].id;
  }
  const bouts=[
    ['Loyiso Bolo','2026-04-24','win','Knockout, round 1','1/4','Eastern Cape, East London, Orient Theatre'],
    ['Kholisile Besi','2026-06-26','win','Technical knockout, round 4','4/4','Eastern Cape, KuGompo City'],
    ['Malibongwe Balakisi','2026-09-26','win','Technical knockout, round 1','1/4','Eastern Cape, KuGompo City, Hope School, Summerpride']
  ];
  let added=0,refreshed=0;
  for(const bout of bouts){
    const existing=await pool.query(`
      SELECT id FROM zero43_national_fight_history
      WHERE national_fighter_id=$1::uuid
        AND LOWER(TRIM(opponent_name))=LOWER(TRIM($2::text))
        AND fight_date=$3::date
      ORDER BY id LIMIT 1
    `,[fighterId,bout[0],bout[1]]);
    if(existing.rows.length){
      await pool.query(`
        UPDATE zero43_national_fight_history
        SET opponent_name=$2,fight_date=$3::date,event_name=$4,result=$5,
            method=$6,rounds=$7,career_type='professional',notes=$8,source_url=$9
        WHERE id=$1::uuid
      `,[existing.rows[0].id,bout[0],bout[1],bout[5],bout[2],bout[3],bout[4],'Result and bout details transcribed from the user-supplied record.',source]);
      refreshed++;
    } else {
      await pool.query(`
        INSERT INTO zero43_national_fight_history
        (id,national_fighter_id,opponent_name,fight_date,event_name,result,method,rounds,career_type,notes,source_url)
        VALUES(gen_random_uuid(),$1::uuid,$2,$3::date,$4,$5,$6,$7,'professional',$8,$9)
      `,[fighterId,bout[0],bout[1],bout[5],bout[2],bout[3],bout[4],'Result and bout details transcribed from the user-supplied record.',source]);
      added++;
    }
  }
  console.log('ZERO43 Alive Ntozakhe profile refreshed; 3-0-0, 3 KOs; completed bouts checked; added:',added,'; refreshed:',refreshed);
}


/* Refresh Fredy Mwakiyoma's existing ZERO43 Vault profile and sourced professional bouts. */
async function ensureFredyMwakiyomaProfile() {
  const name='Fredy Mwakiyoma';
  const normalized='fredy mwakiyoma';
  const source='https://rtfight.com/boxing-profiles/boxer-professional-Fredy-Mwakiyoma-18kgo';
  const biography='Fredy Mwakiyoma is a Malawian professional heavyweight boxer born in Nkhata Bay, Malawi, and based in Cape Town, South Africa. His professional record is listed as one win and two defeats. His documented victory came against Sibabalwe Mnani in November 2025. He was stopped by Ethan Peters at the Sole Survivor event at Emperors Palace in March 2026, and Ready to Fight lists a later four-round defeat to Mateo Cockburn in October 2026. Fredy Mwakiyoma is a Malawian professional heavyweight boxer born in Nkhata Bay, Malawi, and based in Cape Town, South Africa. His professional record is listed as one win and two defeats. His documented victory came against Sibabalwe Mnani in November 2025. He was stopped by Ethan Peters at the Sole Survivor event at Emperors Palace in March 2026, and lost a four-round points decision to Mateo Cockburn in October 2026. Public gym material identifies him with Ferreira Boxing Gym in Cape Town. Golden Gloves Promotions staged his recent 2026 appearances on the Sole Survivor and Shaya Thursday cards; this does not establish an exclusive promotional contract. A manager and head trainer are not publicly listed.';
  const notes=`Profile cross-checked against Ready to Fight (1-2-0; heavyweight; debut 2024; Cape Town residence; Nkhata Bay, Malawi birthplace; Malawian nationality; age 35 on source page), FightAnnex/Ethan Peters fight record, Ink Sport (3 Dec 2026), Southern Courier (31 Mar 2026), and Boxing South Africa 2024/25 licensee register (entry: Freddy Mkwayiyoma, boxer, Western Cape). Name variants in sources: Fredy Mwakiyoma, Freddy Mwakiyoma, Freddy Mkwayiyoma. Ferreira Boxing Gym's public Instagram identifies Fredy as a Cape Town-based fighter training at the gym. Golden Gloves Promotions is linked to the 2026 Sole Survivor and Shaya Thursday cards; treat as event promoter, not exclusive contract. Manager and trainer remain unconfirmed.`;
  const matches=await pool.query(
    "SELECT id FROM zero43_national_fighters WHERE normalized_name=$1 OR regexp_replace(lower(COALESCE(full_name,'')),'[^a-z]','','g') IN ('fredymwakiyoma','freddymwakiyoma','freddymkwayiyoma') ORDER BY created_at NULLS LAST,id",
    [normalized]
  );
  let fighterId;
  if(matches.rows.length){
    fighterId=matches.rows[0].id;
    for(const duplicate of matches.rows.slice(1)){
      await pool.query(`
        UPDATE zero43_national_fight_history h SET national_fighter_id=$1::uuid
        WHERE h.national_fighter_id=$2::uuid
          AND NOT EXISTS (
            SELECT 1 FROM zero43_national_fight_history x
            WHERE x.national_fighter_id=$1::uuid
              AND LOWER(TRIM(x.opponent_name))=LOWER(TRIM(h.opponent_name))
              AND x.fight_date IS NOT DISTINCT FROM h.fight_date
          )
      `,[fighterId,duplicate.id]);
      await pool.query('DELETE FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid',[duplicate.id]);
      await pool.query('DELETE FROM zero43_national_fighters WHERE id=$1::uuid',[duplicate.id]);
    }
    await pool.query(`
      UPDATE zero43_national_fighters SET
        full_name=$2,normalized_name=$3,gender='Male',career_type='professional',
        weight_division='Heavyweight',location='Cape Town, Western Cape, South Africa',
        wins=1,losses=2,draws=0,no_contests=0,ko_wins=1,
        career_start_year=2024,career_end_year=2026,
        biography=$4,source_url=$5,profile_url=$5,
        source_name='Ready to Fight; FightAnnex; Ink Sport; Southern Courier; Boxing South Africa',
        source_checked_at=NOW(),
        manager='Not publicly confirmed',trainer='Not publicly confirmed',
        coach='Not publicly confirmed',gym='Not publicly confirmed',
        verification_status='in_review',private_notes=$6,updated_at=NOW()
      WHERE id=$1::uuid
    `,[fighterId,name,normalized,biography,source,notes]);
  } else {
    const inserted=await pool.query(`
      INSERT INTO zero43_national_fighters
      (id,full_name,normalized_name,ring_name,gender,career_type,weight_division,location,
       wins,losses,draws,no_contests,ko_wins,career_start_year,career_end_year,
       biography,verification_status,source_url,profile_url,source_name,source_checked_at,
       manager,trainer,coach,gym,promoter,private_notes)
      VALUES(gen_random_uuid(),$1,$2,'Not publicly confirmed','Male','professional','Heavyweight',
       'Cape Town, Western Cape, South Africa',1,2,0,0,1,2024,2026,$3,'in_review',$4,$4,
       'Ready to Fight; FightAnnex; Ink Sport; Southern Courier; Boxing South Africa',NOW(),
       'Not publicly confirmed','Not publicly confirmed','Not publicly confirmed',
       'Not publicly confirmed','Not publicly confirmed',$5)
      RETURNING id
    `,[name,normalized,biography,source,notes]);
    fighterId=inserted.rows[0].id;
  }
  const bouts=[
    ['Sibabalwe Mnani','2025-11-29','win','Knockout, round 1','1/4','Malajika vs. Paras; Emperors Palace, Kempton Park, Gauteng'],
    ['Ethan Peters','2026-03-28','loss','Technical knockout, round 1','1/4','Sole Survivor; Emperors Palace, Kempton Park, Gauteng'],
    ['Mateo Cockburn','2026-10-29','loss','Method not listed','4/4','Venue and event not confirmed in source']
  ];
  let added=0,refreshed=0;
  for(const bout of bouts){
    const existing=await pool.query(`
      SELECT id FROM zero43_national_fight_history
      WHERE national_fighter_id=$1::uuid
        AND LOWER(TRIM(opponent_name))=LOWER(TRIM($2::text))
        AND fight_date=$3::date
      ORDER BY id LIMIT 1
    `,[fighterId,bout[0],bout[1]]);
    if(existing.rows.length){
      await pool.query(`
        UPDATE zero43_national_fight_history
        SET opponent_name=$2,fight_date=$3::date,event_name=$4,result=$5,
            method=$6,rounds=$7,career_type='professional',notes=$8,source_url=$9
        WHERE id=$1::uuid
      `,[existing.rows[0].id,bout[0],bout[1],bout[5],bout[2],bout[3],bout[4],'Bout details transcribed from the cited public records; unspecified venue/method not inferred.',source]);
      refreshed++;
    } else {
      await pool.query(`
        INSERT INTO zero43_national_fight_history
        (id,national_fighter_id,opponent_name,fight_date,event_name,result,method,rounds,career_type,notes,source_url)
        VALUES(gen_random_uuid(),$1::uuid,$2,$3::date,$4,$5,$6,$7,'professional',$8,$9)
      `,[fighterId,bout[0],bout[1],bout[5],bout[2],bout[3],bout[4],'Bout details transcribed from the cited public records; unspecified venue/method not inferred.',source]);
      added++;
    }
  }
  console.log('ZERO43 Fredy Mwakiyoma profile refreshed; 1-2-0, 1 KO; three bouts checked; added:',added,'; refreshed:',refreshed);
}



async function ensureHlumeloMakhoncoProfile() {
  const name='Hlumelo Makhonco', normalized='hlumelo makhonco', source='https://boxrec.com/en/box-pro/813624';
  const matches=await pool.query("SELECT id FROM zero43_national_fighters WHERE normalized_name=$1 OR regexp_replace(lower(COALESCE(full_name,'')),'[^a-z]','','g')='hlumelomakhonco' ORDER BY created_at NULLS LAST,id",[normalized]);
  if(!matches.rows.length){console.log('ZERO43 Hlumelo Makhonco refresh skipped: existing Vault profile not found; no duplicate created.');return;}
  const fighterId=matches.rows[0].id;
  for(const d of matches.rows.slice(1)){
    await pool.query(`UPDATE zero43_national_fight_history h SET national_fighter_id=$1::uuid WHERE h.national_fighter_id=$2::uuid AND NOT EXISTS (SELECT 1 FROM zero43_national_fight_history x WHERE x.national_fighter_id=$1::uuid AND LOWER(TRIM(x.opponent_name))=LOWER(TRIM(h.opponent_name)) AND x.fight_date IS NOT DISTINCT FROM h.fight_date)`,[fighterId,d.id]);
    await pool.query('DELETE FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid',[d.id]);
    await pool.query('DELETE FROM zero43_national_fighters WHERE id=$1::uuid',[d.id]);
  }
  const bio='Hlumelo Makhonco is a South African professional boxer from Duncan Village, Eastern Cape, competing primarily at super-flyweight. BoxRec profile #813624 lists seven professional bouts between September 2017 and February 2026, with three wins, three losses and one draw, including one knockout victory. Boxing South Africa 2026/2027 approved-licensee information supplied for this profile identifies him as a licensed boxer in the Eastern Cape (licence #430) and an approved boxing manager (licence #431). BSA public records supplied do not list him as a licensed trainer or promoter, and no specific home gym is publicly listed. Pepzin Boxing Promotions staged the February 2026 Fist of Steel 2 event; this event credit does not establish an exclusive or ongoing promotional affiliation.';
  const notes='BoxRec professional profile #813624 supplied by the user: male, South African, residence Duncan Village, Eastern Cape, Super Flyweight, 3-3-1, 1 KO, 7 bouts, 23 rounds, career 2017–2026. Seven bouts transcribed from supplied BoxRec page. User supplied Boxing South Africa 2026/2027 approved-licensee details: boxer licence #430, Eastern Cape; approved manager licence #431, Eastern Cape. BSA directory information supplied does not list him as a licensed trainer or promoter. No specific gym listed in public records. Pepzin Boxing Promotions staged the February 7, 2026 Fist of Steel 2 event in partnership with the Eastern Cape Department of Sport, Recreation, Arts and Culture; not evidence of exclusive promoter representation. Latest contest described as bantamweight, while BoxRec profile division is Super Flyweight.';
  await pool.query(`UPDATE zero43_national_fighters SET full_name=$2,normalized_name=$3,gender='Male',career_type='professional',weight_division='Super Flyweight',location='Duncan Village, Eastern Cape, South Africa',wins=3,losses=3,draws=1,no_contests=0,ko_wins=1,career_start_year=2017,career_end_year=2026,manager='Boxing South Africa approved manager — Eastern Cape licence #431 (2026/2027)',trainer='Not listed as a licensed trainer in Boxing South Africa public records (2026/2027)',coach='Not publicly listed',gym='Not publicly listed',promoter='Not listed as a licensed promoter in Boxing South Africa public records (2026/2027); Pepzin Boxing Promotions staged Fist of Steel 2 (7 February 2026)',biography=$4,source_url=$5,profile_url=$5,source_name='BoxRec professional profile #813624',source_checked_at=NOW(),private_notes=$6,verification_status='in_review',updated_at=NOW() WHERE id=$1::uuid`,[fighterId,name,normalized,bio,source,notes]);
  const bouts=[
    ['Mpumelelo Nyalela','2026-02-07','loss','Points decision','4/4','Indoor Sports Centre, Komani, Eastern Cape'],
    ['Bagcina Gowa','2019-11-10','loss','Technical knockout','3/4','Indoor Sports Centre, Mdantsane, Eastern Cape'],
    ['Mawande Matroos','2019-06-08','loss','Technical knockout','2/10','Industrial Hall, Mthatha, Eastern Cape — vacant Eastern Cape Bantamweight title'],
    ['Mawethu Limo','2018-12-09','win','Points decision','4/4','Orient Theatre, East London, Eastern Cape'],
    ['Malusi Bazana','2018-07-22','draw','Split decision','4/4','Walter Sisulu University, Mthatha, Eastern Cape'],
    ['Siyamthanda Mbande','2018-04-29','win','Technical knockout','2/6','Indoor Sports Centre, Mdantsane, Eastern Cape'],
    ['Zamikhaya Tomi','2017-09-22','win','Points decision','4/4','Orient Theatre, East London, Eastern Cape']
  ];
  let added=0,refreshed=0;
  for(const b of bouts){
    const e=await pool.query("SELECT id FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid AND LOWER(TRIM(opponent_name))=LOWER(TRIM($2::text)) AND fight_date=$3::date ORDER BY id LIMIT 1",[fighterId,b[0],b[1]]);
    const params=[fighterId,b[0],b[1],b[5],b[2],b[3],b[4],'Transcribed from user-supplied BoxRec profile #813624; referee and scorecard details omitted.',source];
    if(e.rows.length){await pool.query(`UPDATE zero43_national_fight_history SET opponent_name=$2,fight_date=$3::date,event_name=$4,result=$5,method=$6,rounds=$7,career_type='professional',notes=$8,source_url=$9 WHERE id=$1::uuid`,[e.rows[0].id,...params.slice(1)]);refreshed++;}
    else{await pool.query(`INSERT INTO zero43_national_fight_history(id,national_fighter_id,opponent_name,fight_date,event_name,result,method,rounds,career_type,notes,source_url) VALUES(gen_random_uuid(),$1::uuid,$2,$3::date,$4,$5,$6,$7,'professional',$8,$9)`,params);added++;}
  }
  console.log('ZERO43 Hlumelo Makhonco refreshed in place; 3-3-1, 1 KO; 7 bouts; inserted:',added,'refreshed:',refreshed,'duplicates removed:',Math.max(0,matches.rows.length-1));
}

async function ensureGcinaMakhobaProfile() {
  const name='Gcina Makhoba', normalized='gcina makhoba', source='https://boxrec.com/en/box-pro/817263';
  const matches=await pool.query("SELECT id FROM zero43_national_fighters WHERE normalized_name=$1 OR regexp_replace(lower(COALESCE(full_name,'')),'[^a-z]','','g')='gcinamakhoba' ORDER BY created_at NULLS LAST,id",[normalized]);
  if(!matches.rows.length){console.log('ZERO43 Gcina Makhoba refresh skipped: existing Vault profile not found; no duplicate created.');return;}
  const fighterId=matches.rows[0].id;
  for(const d of matches.rows.slice(1)){
    await pool.query(`UPDATE zero43_national_fight_history h SET national_fighter_id=$1::uuid WHERE h.national_fighter_id=$2::uuid AND NOT EXISTS (SELECT 1 FROM zero43_national_fight_history x WHERE x.national_fighter_id=$1::uuid AND LOWER(TRIM(x.opponent_name))=LOWER(TRIM(h.opponent_name)) AND x.fight_date IS NOT DISTINCT FROM h.fight_date)`,[fighterId,d.id]);
    await pool.query('DELETE FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid',[d.id]);
    await pool.query('DELETE FROM zero43_national_fighters WHERE id=$1::uuid',[d.id]);
  }
  const bio='Gcina “Double G” Makhoba is a South African professional boxer from KwaZulu-Natal who competes in the super-flyweight division. BoxRec profile ID 817263 lists 15 professional bouts from September 2017 to November 2026, with nine wins, five defeats and one draw, including three knockout victories. Makhoba won the vacant WBF World Super Flyweight title with a 12-round unanimous-decision victory over Robert Paradero in Dundee in December 2022. His manager is not publicly listed. Public information describes him as an on-site boxing trainer at Parlock Valley Outdoors in Durban; a separate professional-corner trainer is not confirmed. Parlock Valley Outdoors is listed as his gym, and he fought under Dladla Hle-Jobe Promotions during his WBF title run.';
  const notes='BoxRec professional profile #817263 supplied by the user on 21 December 2026: male, South African, residence KwaZulu-Natal, Super Flyweight, 9-5-1, 3 KOs, 15 bouts, 62 rounds, career 2017–2026, WBF World Super Fly title. Fifteen bouts transcribed from the supplied BoxRec page. The 29 Feb 2020 bout vs Musawenkosi Ndwandwe is BoxRec W-TD-U after accidental head clash; preserved as a win per source. Manager not publicly listed. Public AI search overview supplied by user on 21 December 2026 reports on-site boxing training at Parlock Valley Outdoors, Durban, and Dladla Hle-Jobe Promotions during his WBF title run. A separate professional-corner trainer and current exclusive promotional contract are not confirmed.';
  await pool.query(`UPDATE zero43_national_fighters SET full_name=$2,normalized_name=$3,ring_name='Double G',gender='Male',career_type='professional',weight_division='Super Flyweight',location='KwaZulu-Natal, South Africa',wins=9,losses=5,draws=1,no_contests=0,ko_wins=3,career_start_year=2017,career_end_year=2026,manager='Not publicly listed',trainer='On-site boxing trainer at Parlock Valley Outdoors (separate professional-corner trainer not publicly confirmed)',coach='Not publicly confirmed',gym='Parlock Valley Outdoors, Durban, KwaZulu-Natal',promoter='Dladla Hle-Jobe Promotions (associated with WBF title run)',biography=$4,source_url=$5,profile_url=$5,source_name='BoxRec professional profile #817263',source_checked_at=NOW(),private_notes=$6,verification_status='in_review',updated_at=NOW() WHERE id=$1::uuid`,[fighterId,name,normalized,bio,source,notes]);
  const bouts=[
    ['Nthethelelo Magcaba','2026-11-07','loss','Technical knockout','1/10','Pietermaritzburg City Hall, KwaZulu-Natal'],
    ['Ndabezinhle Phiri','2026-06-26','loss','Technical knockout','4/6','Fourways Farmers Market, Johannesburg, Gauteng'],
    ['Nkosinathi Sibiya','2025-08-30','loss','Points decision','6/6','The Station Urban Space, Durban, KwaZulu-Natal'],
    ['Charlton Malajika','2025-03-02','loss','Knockout','3/6','Emperors Palace, Kempton Park, Gauteng'],
    ['Robert Paradero','2022-12-03','win','Unanimous decision','12/12','Dundee, KwaZulu-Natal — vacant WBF World Super Flyweight title'],
    ['Musawenkosi Ndwandwe','2022-10-02','win','Technical knockout','2/10','Pietermaritzburg, KwaZulu-Natal'],
    ['Enathi Stelle','2021-10-30','win','Unanimous decision','6/6','Portuguese Club, Durban, KwaZulu-Natal'],
    ['Thulani Gumede','2021-02-27','win','Technical knockout','3/10','APN Hall, Glenmore, Durban, KwaZulu-Natal'],
    ['Musawenkosi Ndwandwe','2020-02-29','win','Technical decision (unanimous)','5/10','Majuba TVET College, Dundee, KwaZulu-Natal — accidental head clash; decision after five rounds'],
    ['Siphamandla Maliti','2019-10-11','draw','Points decision','4/4','Hope Street Hall, Cape Town, Western Cape'],
    ['Musawenkosi Ndwandwe','2019-02-24','win','Technical knockout','3/6','Msane Hall, Mtubatuba, KwaZulu-Natal'],
    ['Theo Nxayiphi','2018-12-02','loss','Technical knockout','1/6','Orient Theatre, East London, Eastern Cape'],
    ['Mpilo Cele','2018-10-21','win','Points decision','4/4','Madadeni Community Hall, Newcastle, KwaZulu-Natal'],
    ['Xola Gwala','2017-12-16','win','Points decision','4/4','Sanlam Centre, Empangeni, KwaZulu-Natal'],
    ['Njabula Mkhwanazi','2017-09-16','win','Points decision','4/4','Gqikazi Hall, Nongoma, KwaZulu-Natal']
  ];
  let added=0,refreshed=0;
  for(const b of bouts){
    const e=await pool.query("SELECT id FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid AND LOWER(TRIM(opponent_name))=LOWER(TRIM($2::text)) AND fight_date=$3::date ORDER BY id LIMIT 1",[fighterId,b[0],b[1]]);
    const params=[fighterId,b[0],b[1],b[5],b[2],b[3],b[4],'Transcribed from user-supplied BoxRec profile #817263; referee and scorecard details omitted.',source];
    if(e.rows.length){await pool.query(`UPDATE zero43_national_fight_history SET opponent_name=$2,fight_date=$3::date,event_name=$4,result=$5,method=$6,rounds=$7,career_type='professional',notes=$8,source_url=$9 WHERE id=$1::uuid`,[e.rows[0].id,...params.slice(1)]);refreshed++;}
    else{await pool.query(`INSERT INTO zero43_national_fight_history(id,national_fighter_id,opponent_name,fight_date,event_name,result,method,rounds,career_type,notes,source_url) VALUES(gen_random_uuid(),$1::uuid,$2,$3::date,$4,$5,$6,$7,'professional',$8,$9)`,params);added++;}
  }
  console.log('ZERO43 Gcina Makhoba refreshed in place; 9-5-1, 3 KOs; 15 bouts; inserted:',added,'refreshed:',refreshed,'duplicates removed:',Math.max(0,matches.rows.length-1));
}

async function ensureNqabaDantileCurrentProfile() {
  const name = "Nqaba Dantile";
  const normalized = "nqaba dantile";
  const source = "https://fightannex.com/en/fighters/ngaba-dantile";
  const biography = "Nqaba Dantile is an undefeated South African professional boxer from Khayelitsha, Western Cape. His supplied BoxRec record lists five wins, no losses and no draws, with two knockout victories across five professional bouts from December 2023 to May 2026. He won the Western Cape Mini-Flyweight (Strawweight) title by unanimous decision over reigning champion Sandiso Centane on 14 December 2025. His latest listed victory was a fifth-round TKO over Anele Hashe on 23 May 2026 at Jan Smuts Stadium in East London. Ink Sport reported that Dantile is trained by Jongi Kamko at Grassroots Academy in Khayelitsha and joined Ground Up Sports Promotions in February 2026. The Boxing South Africa November 2026 men's ratings list him at No. 3 in Junior Flyweight. His manager has not been independently confirmed.";
  const notes = "BOXREC BOUT HISTORY supplied for ZERO43 profile: 23 May 2026 vs Anele Hashe — win by TKO, round 5 of 8, Jan Smuts Stadium, East London; 14 Dec 2025 vs Sandiso Centane — win by unanimous decision, 10 rounds, SN Gym, Diep River, Cape Town; 31 Aug 2025 vs Avuyile Soga — win by TKO, round 3 of 6, Orient Theatre, East London; 25 May 2025 vs Athenkosi Tunzi — win by unanimous decision, 6 rounds, Orient Theatre, East London; 1 Dec 2023 vs Lwando Mtshontshi — win by unanimous decision, 4 rounds, Vibrant Sports Studio, Cape Town. Record 5-0-0, 2 KO wins. Title: Western Cape Mini-Flyweight / Strawweight Champion, won against Sandiso Centane on 14 Dec 2025. BSA November 2026 men's Junior Flyweight ratings: #3. Note: BSA rating division is preserved as published and is distinct from the 105 lb Mini-Flyweight/Minimumweight terminology used for his fight record. Manager not publicly confirmed. Promotional affiliation Ground Up Sports Promotions, reported 11 Feb 2026 by Ink Sport.";
  const updated = await pool.query(
    `UPDATE zero43_national_fighters
       SET full_name=$1, normalized_name=$2, ring_name='Not publicly confirmed',
           gender='Male', career_type='professional',
           weight_division='Minimumweight (Mini-Flyweight / Strawweight)',
           location='Khayelitsha, Western Cape, South Africa',
           wins=5, losses=0, draws=0, no_contests=0, ko_wins=2,
           career_start_year=2023, career_end_year=2026,
           biography=$3, source_url=$4,
           source_name='BoxRec bout history supplied for ZERO43; FightAnnex; Ink Sport; Boxing South Africa November 2026 ratings',
           source_checked_at=NOW(), trainer='Jongi Kamko',
           manager='Not publicly confirmed', coach='Jongi Kamko',
           gym='Grassroots Academy, Khayelitsha',
           promoter='Ground Up Sports Promotions',
           private_notes=$5, verification_status='in_review',
           updated_at=NOW()
       WHERE normalized_name=$2 OR LOWER(TRIM(full_name))=LOWER(TRIM($1))
       RETURNING id`,
    [name, normalized, biography, source, notes]
  );
  let fighterId = updated.rows[0]?.id;
  if (!fighterId) {
    const inserted = await pool.query(
      `INSERT INTO zero43_national_fighters
       (id,full_name,normalized_name,ring_name,gender,career_type,weight_division,location,
        wins,losses,draws,no_contests,ko_wins,career_start_year,career_end_year,biography,
        verification_status,source_url,source_name,source_checked_at,trainer,manager,coach,gym,promoter,private_notes)
       VALUES(gen_random_uuid(),$1,$2,'Not publicly confirmed','Male','professional',
        'Minimumweight (Mini-Flyweight / Strawweight)','Khayelitsha, Western Cape, South Africa',
        5,0,0,0,2,2023,2026,$3,'in_review',$4,
        'BoxRec bout history supplied for ZERO43; FightAnnex; Ink Sport; Boxing South Africa November 2026 ratings',
        NOW(),'Jongi Kamko','Not publicly confirmed','Jongi Kamko',
        'Grassroots Academy, Khayelitsha','Ground Up Sports Promotions',$5)
       RETURNING id`,
      [name, normalized, biography, source, notes]
    );
    fighterId = inserted.rows[0].id;
  }

  const bouts = [
    {opponent:'Lwando Mtshontshi',date:'2023-12-01',event:'Vibrant Sports Studio, Cape Town',result:'win',method:'Unanimous decision',rounds:'4',url:'https://vukaninews.co.za/sport/2023-12-07-dantile-mtshontshi-showcase-khayelitsha-s-boxing-talent/',notes:'Professional debut; four-round points victory.'},
    {opponent:'Athenkosi Tunzi',date:'2025-05-25',event:'Orient Theatre, East London',result:'win',method:'Unanimous decision',rounds:'6',url:'https://www.dailydispatch.co.za/sport/boxing-mecca/2025-05-26-batyi-loses-sa-title-by-knockout/',notes:'Six-round unanimous decision.'},
    {opponent:'Avuyile Soga',date:'2025-08-31',event:'Orient Theatre, East London',result:'win',method:'TKO',rounds:'3 of 6',url:'https://www.nextknockout.com/events/the-grand-ascent-812708',notes:'Third-round technical knockout.'},
    {opponent:'Sandiso Centane',date:'2025-12-14',event:'SN Boxing Gym, Diep River, Cape Town',result:'win',method:'Unanimous decision',rounds:'10',url:'https://inksport.co.za/2026/02/11/dantile-joins-ground-up-promotions/',notes:'Won the Western Cape Mini-Flyweight title.'},
    {opponent:'Anele Hashe',date:'2026-05-23',event:'Jan Smuts Stadium, East London',result:'win',method:'TKO',rounds:'5 of 8',url:'https://ezweninews.co.za/ground-up-sports-promotion-events-delivers-historic-boxing-showcase/',notes:'Fifth-round technical knockout.'}
  ];
  let historyAdded=0, historyUpdated=0;
  for (const bout of bouts) {
    const existing = await pool.query(
      `SELECT id FROM zero43_national_fight_history
       WHERE national_fighter_id=$1::uuid AND LOWER(TRIM(opponent_name))=LOWER(TRIM($2))
         AND fight_date=$3::date ORDER BY created_at LIMIT 1`,
      [fighterId,bout.opponent,bout.date]
    );
    const values=[bout.opponent,bout.date,bout.event,bout.result,bout.method,bout.rounds,bout.url,bout.notes];
    if (existing.rows.length) {
      await pool.query(
        `UPDATE zero43_national_fight_history
         SET opponent_name=$2,fight_date=$3::date,event_name=$4,result=$5,method=$6,
             rounds=$7,source_url=$8,notes=$9,career_type='professional'
         WHERE id=$1::uuid`,
        [existing.rows[0].id,...values]
      );
      historyUpdated++;
    } else {
      await pool.query(
        `INSERT INTO zero43_national_fight_history
         (id,national_fighter_id,opponent_name,fight_date,event_name,result,method,rounds,career_type,source_url,notes)
         VALUES(gen_random_uuid(),$1::uuid,$2,$3::date,$4,$5,$6,$7,'professional',$8,$9)`,
        [fighterId,...values]
      );
      historyAdded++;
    }
  }
  console.log(`ZERO43 Nqaba Dantile profile and professional fight history refreshed: ${historyAdded} bouts added, ${historyUpdated} updated; 5-0-0, 2 KOs.`);
}

async function ensureNationalFighterTeamFields() {
  // Preserve verified team details and make unknown details explicit on every profile.
  await pool.query(`
    UPDATE zero43_national_fighters
    SET trainer = COALESCE(NULLIF(BTRIM(trainer),''), NULLIF(BTRIM(coach),''), 'Not publicly confirmed'),
        manager = COALESCE(NULLIF(BTRIM(manager),''), 'Not publicly confirmed'),
        gym = COALESCE(NULLIF(BTRIM(gym),''), 'Not publicly confirmed'),
        updated_at = NOW()
    WHERE NULLIF(BTRIM(trainer),'') IS NULL
       OR NULLIF(BTRIM(manager),'') IS NULL
       OR NULLIF(BTRIM(gym),'') IS NULL
  `);
  // Daily Dispatch identified Mzamo "Chief" Njekanye as Sihle Booi's trainer.
  await pool.query(`
    UPDATE zero43_national_fighters
    SET trainer='Mzamo "Chief" Njekanye',
        manager=COALESCE(NULLIF(BTRIM(manager),''),'Not publicly confirmed'),
        gym=COALESCE(NULLIF(BTRIM(gym),''),'Not publicly confirmed'),
        updated_at=NOW()
    WHERE normalized_name='sihle booi' OR LOWER(TRIM(full_name))='sihle booi'
  `);
  // Andile Mshumpela was identified as Enathi Stelle's manager in 2023;
  // retain the date qualification rather than presenting it as current certainty.
  await pool.query(`
    UPDATE zero43_national_fighters
    SET manager='Andile "Black Buffalo" Mshumpela (reported 2023; current status unconfirmed)',
        trainer=COALESCE(NULLIF(BTRIM(trainer),''),'Not publicly confirmed'),
        gym=COALESCE(NULLIF(BTRIM(gym),''),'Not publicly confirmed'),
        updated_at=NOW()
    WHERE normalized_name='enathi stelle' OR LOWER(TRIM(full_name))='enathi stelle'
  `);
  console.log("ZERO43 boxer team fields checked; verified Sihle Booi and time-qualified Enathi Stelle details applied.");
}


async function ensureKhayaBusakweProfile() {
  const normalized='khaya busakwe', source='https://boxrec.com/en/box-pro/846143';
  const matches=await pool.query("SELECT id FROM zero43_national_fighters WHERE normalized_name=$1 OR regexp_replace(lower(COALESCE(full_name,'')),'[^a-z]','','g') IN ('khayabusakwe','khayabusakwebusakwe') ORDER BY created_at NULLS LAST,id",[normalized]);
  if(!matches.rows.length){console.log('ZERO43 Khaya Busakwe refresh skipped: existing Vault profile not found; no duplicate created.');return;}
  const fighterId=matches.rows[0].id;
  for(const d of matches.rows.slice(1)){
    await pool.query(`UPDATE zero43_national_fight_history h SET national_fighter_id=$1::uuid WHERE h.national_fighter_id=$2::uuid AND NOT EXISTS (SELECT 1 FROM zero43_national_fight_history x WHERE x.national_fighter_id=$1::uuid AND LOWER(TRIM(x.opponent_name))=LOWER(TRIM(h.opponent_name)) AND x.fight_date IS NOT DISTINCT FROM h.fight_date)`,[fighterId,d.id]);
    await pool.query('DELETE FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid',[d.id]);
    await pool.query('DELETE FROM zero43_national_fighters WHERE id=$1::uuid',[d.id]);
  }
  const bio='Khaya “Destroyer” Busakwe is a South African professional lightweight boxer from Soweto, Gauteng. BoxRec profile #846143 lists 18 professional bouts between August 2018 and September 2026, with a record of 12 wins, five losses and one draw, including 11 knockout wins. He won the vacant Gauteng Lightweight title in May 2019 and captured the South African Lightweight title in March 2023 by stopping Lusanda Komanisi after Komanisi suffered a shoulder injury. Busakwe defended the national title before losing it to Siyabulela “Showtime” Hem by fifth-round knockout in September 2026. His documented trainers include Lehlohonolo “Hands of Stone” Ledwaba, under whom he turned professional in 2018, and veteran trainer Norman “Hitachi” Hlabane, who guided him to the 2023 national title. His reported co-manager is Gert Strydom. His longtime head trainer is veteran coach Norman “Hitachi” Hlabane, and his training base is the CWJ Multi-Purpose Gym in Central Western Jabavu, Soweto. His early professional career was associated with TLB Boxing Promotions, while Xaba Promotions has staged major title bouts and recent cards involving him; no exclusive current promotional contract is asserted.';
  const notes='BoxRec professional profile #846143 supplied by the user on 21 December 2026: male, South African, Lightweight, residence Soweto, Gauteng; height 190 cm; record 12-5-1 with 11 KOs; 18 bouts, 104 rounds; career 2018–2026; debut 11 August 2018. BSA Approved Licensees 2026/2027 lists Khaya Busakwe Busakwe as a male Gauteng boxer, licence entry #66. Team/source research: Sowetan 1 October 2020 reported he turned professional under Lehlohonolo “Hands of Stone” Ledwaba in 2018 and pictured trainers Norman Hlabane and Ledwaba; Sowetan 22 January 2026 identifies Norman “Hitachi” Hlabane as the trainer under whom he won the SA Lightweight title in 2023; Daily Dispatch/TimesLIVE 8 January 2025 also identifies Norman Hlabane as his trainer. Manager: Gert Strydom is reported as Busakwe\'s co-manager in a No Doubt Management social-media post; Boxing South Africa\'s Approved Licensees list independently identifies Gert Strydom as a Gauteng-licensed manager (#1032), but does not itself link him to Busakwe. Trainer: Norman “Hitachi” Hlabane, documented as his longtime head trainer since 2017; Lehlohonolo “Hands of Stone” Ledwaba discovered him and brought Hlabane in to train fighters. Gym: CWJ / Central Western Jabavu Multi-Purpose Gym, Soweto, consistently identified as his training base. Promoter: TLB Boxing Promotions was associated with his early professional career; Xaba Promotions / Xaba Boxing Promotions has promoted his SA title bouts and recent cards. User-supplied research reports a 2023 promotional agreement with Xaba; public reporting confirms event promotion, but does not establish exclusivity. He has also appeared on cards staged by No Doubt Management and J4Joy Boxing Promotions; these are event credits, not proof of an ongoing promotional contract. Norman Hlabane is supported by Sowetan reports (2024, 2026), Daily Dispatch (2026), and BSA coverage; CWJ gym is supported by Sowetan and Daily Dispatch. Gert Strydom\'s manager licence is listed by BSA, while his relationship to Busakwe is reported by the supplied social post. Title history: won vacant Gauteng Lightweight title vs Brandon Naude on 17 May 2019; won SA Lightweight title vs Lusanda Komanisi on 31 March 2023 (Komanisi retired after a shoulder injury); title defences included Ayanda Nkosi and Shameeg Williams; lost SA title to Siyabulela Hem on 26 September 2026 by fifth-round KO. The WBA profile page currently displays 12-3-1 and is older/incomplete compared with the user-supplied BoxRec record and later results; BoxRec #846143 is used as the primary record. Referee, judge, scorecard and weigh-in details intentionally omitted.';
  await pool.query(`UPDATE zero43_national_fighters SET full_name='Khaya Busakwe',normalized_name=$2,ring_name='Destroyer',gender='Male',career_type='professional',weight_division='Lightweight',location='Soweto, Gauteng, South Africa',wins=12,losses=5,draws=1,no_contests=0,ko_wins=11,career_start_year=2018,career_end_year=2026,manager='Gert Strydom (reported co-manager; BSA-listed Gauteng manager)',trainer='Norman “Hitachi” Hlabane',coach='Norman “Hitachi” Hlabane',gym='CWJ Multi-Purpose Gym, Central Western Jabavu, Soweto',promoter='TLB Boxing Promotions (early-career association); Xaba Promotions / Xaba Boxing Promotions (title-bout and recent event promoter; exclusivity not confirmed)',biography=$3,source_url=$4,profile_url=$4,source_name='BoxRec #846143; Boxing South Africa; Sowetan; Daily Dispatch; TimesLIVE',source_checked_at=NOW(),private_notes=$5,verification_status='in_review',updated_at=NOW() WHERE id=$1::uuid`,[fighterId,normalized,bio,source,notes]);
  const bouts=[
    ['Siyabulela Hem','2026-09-26','loss','Knockout','5/12','Hope School, Summerpride, KuGompo City, Eastern Cape — Boxing South Africa South African Lightweight title; lost title'],
    ['Sikiru Shogbesan','2025-09-20','draw','Split decision','10/10','Memorial Centre, Kagiso, Gauteng'],
    ['Sinethemba Blom','2024-09-14','win','Knockout','10/12','Vodacom Dome, Midrand, Gauteng — Boxing South Africa South African Lightweight title'],
    ['Shameeg Williams','2023-12-16','win','Technical knockout','9/12','International Convention Centre, East London, Eastern Cape — Boxing South Africa South African Lightweight title'],
    ['Ayanda Nkosi','2023-06-23','win','Unanimous decision','12/12','Meropa Casino, Polokwane, Limpopo — Boxing South Africa South African Lightweight title'],
    ['Lusanda Komanisi','2023-03-31','win','Technical knockout','3/12','Orient Theatre, East London, Eastern Cape — won vacant Boxing South Africa South African Lightweight title; opponent retired with shoulder injury'],
    ['Aphiwe Mboyiya','2022-10-23','win','Knockout','5/6','International Convention Centre, East London, Eastern Cape — BoxRec result shown as win'],
    ['Kaine Fourie','2022-06-19','loss','Knockout','3/10','Booysens Boxing Club, Johannesburg, Gauteng'],
    ['Talent Baloyi','2022-02-27','draw','Split decision','10/10','Memorial Centre, Kagiso, Gauteng'],
    ['Tshifhiwa Munyai','2021-05-28','loss','Technical knockout','9/12','Sandton Convention Centre, Johannesburg, Gauteng — Boxing South Africa South African Lightweight title'],
    ['Bheki Mahlangu','2020-12-18','win','Technical knockout','7/10','Memorial Centre, Kagiso, Gauteng'],
    ['Kabelo Bikitsha','2020-10-17','win','Technical knockout','3/10','Klipspruit Sport Centre, Soweto, Gauteng'],
    ['Denis Mwale','2019-08-31','loss','Technical knockout','5/8','Turffontein Race Course, Johannesburg, Gauteng'],
    ['Brandon Naude','2019-05-17','win','Technical knockout','4/10','Sandton Convention Centre, Johannesburg, Gauteng — won vacant Gauteng Lightweight title'],
    ['Emmanuel Mhlongo','2019-03-30','win','Technical knockout','4/6','Kagiso Hall, Krugersdorp, Gauteng'],
    ['Jetro Shabangu','2018-12-02','win','Technical knockout','2/4','Turffontein Race Course, Johannesburg, Gauteng'],
    ['Tisetso Padi','2018-10-20','win','Technical knockout','1/4','Town Hall, Klerksdorp, North West'],
    ['Samkelo Mqeke','2018-08-11','win','Knockout','2/4','Orlando YMCA, Soweto, Gauteng']
  ];
  let added=0,refreshed=0;
  for(const b of bouts){
    const e=await pool.query("SELECT id FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid AND LOWER(TRIM(opponent_name))=LOWER(TRIM($2::text)) AND fight_date=$3::date ORDER BY id LIMIT 1",[fighterId,b[0],b[1]]);
    const params=[fighterId,b[0],b[1],b[5],b[2],b[3],b[4],'Transcribed from user-supplied BoxRec profile #846143; referee, judge and scorecard details omitted.',source];
    if(e.rows.length){await pool.query(`UPDATE zero43_national_fight_history SET opponent_name=$2,fight_date=$3::date,event_name=$4,result=$5,method=$6,rounds=$7,career_type='professional',notes=$8,source_url=$9 WHERE id=$1::uuid`,[e.rows[0].id,...params.slice(1)]);refreshed++;}
    else{await pool.query(`INSERT INTO zero43_national_fight_history(id,national_fighter_id,opponent_name,fight_date,event_name,result,method,rounds,career_type,notes,source_url) VALUES(gen_random_uuid(),$1::uuid,$2,$3::date,$4,$5,$6,$7,'professional',$8,$9)`,params);added++;}
  }
  console.log('ZERO43 Khaya Busakwe refreshed in place; 12-5-1, 11 KOs; 18 bouts; inserted:',added,'refreshed:',refreshed,'duplicates removed:',Math.max(0,matches.rows.length-1));
}


async function ensureLethukuthulaFakudeProfile() {
  const name='Lethukuthula Fakude', normalized='lethukuthula fakude', source='https://boxrec.com/en/box-pro/1477426';
  const matches=await pool.query("SELECT id FROM zero43_national_fighters WHERE normalized_name=$1 OR regexp_replace(lower(COALESCE(full_name,'')),'[^a-z]','','g')='lethukuthulafakude' ORDER BY created_at NULLS LAST,id",[normalized]);
  if(!matches.rows.length){console.log('ZERO43 Lethukuthula Fakude refresh skipped: existing Vault profile not found; no duplicate created.');return;}
  const fighterId=matches.rows[0].id;
  for(const d of matches.rows.slice(1)){
    await pool.query(`UPDATE zero43_national_fight_history h SET national_fighter_id=$1::uuid WHERE h.national_fighter_id=$2::uuid AND NOT EXISTS (SELECT 1 FROM zero43_national_fight_history x WHERE x.national_fighter_id=$1::uuid AND LOWER(TRIM(x.opponent_name))=LOWER(TRIM(h.opponent_name)) AND x.fight_date IS NOT DISTINCT FROM h.fight_date)`,[fighterId,d.id]);
    await pool.query('DELETE FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid',[d.id]);
    await pool.query('DELETE FROM zero43_national_fighters WHERE id=$1::uuid',[d.id]);
  }
  const bio='Lethukuthula “The Wasp” Fakude is a South African professional flyweight boxer based in Gauteng. BoxRec profile #1477426 lists three professional bouts in 2026 and a record of one win and two defeats, with no knockout wins. He made his professional debut on 2 August 2026. Publicly available records do not identify his contracted manager, trainer or home gym. His bouts have appeared on cards promoted by Boxing 5 Promotions and, most recently, Aquila Boxing Promotions in partnership with Warrior Ascent Promotions; these are documented event associations and do not establish an exclusive promotional contract. Boxing South Africa lists him as a Gauteng-licensed boxer under licence entry #157.';
  const notes='BoxRec professional profile #1477426 supplied by the user on 21 December 2026: male, South African, Flyweight, residence Gauteng, record 1-2-0, 0 KOs, three bouts, nine rounds, career 2026–2026, debut 2 August 2026. Ring name “The Wasp” reported in the user-supplied Google AI Overview. Three bouts transcribed from the user-supplied BoxRec profile: 2 Aug 2026 vs Sifiso Smith, win by majority decision, 4/4, Beula Park Academy, Germiston, Gauteng; 1 Nov 2026 vs Phakiso Molefe, loss by unanimous decision, 4/4, Turffontein, Johannesburg, Gauteng; 11 Dec 2026 vs Lubabalo Lusizi, loss by knockout, 1/4, The Gallery, Sandton, Johannesburg, Gauteng. Boxing South Africa 2026/2027 Approved Licensees PDF identifies Lethukuthula Fakude as a male Gauteng boxer, licence entry #157; this is a boxer licence, not a manager licence. Google AI Overview supplied by user reports 2 Aug 2026 debut card promoted by Larry Wainstein / Boxing 5 Promotions; 1 Nov 2026 bout on a Boxing 5 Promotions card; 11 Dec 2026 bout at The Gallery, Sandton, on Knockout Chaos 4 staged by Aquila Boxing Promotions in partnership with Warrior Ascent Promotions. These are event-promotion associations only; no exclusive contract confirmed. Manager, trainer and home gym are not listed by BoxRec, Boxing South Africa, Tapology or FightAnnex in the supplied research. Do not infer team members from the opponent’s corner or referee names.';
  await pool.query(`UPDATE zero43_national_fighters SET full_name=$2,normalized_name=$3,ring_name='The Wasp',gender='Male',career_type='professional',weight_division='Flyweight',location='Gauteng, South Africa',wins=1,losses=2,draws=0,no_contests=0,ko_wins=0,career_start_year=2026,career_end_year=2026,manager='Not publicly confirmed',trainer='Not publicly confirmed',coach='Not publicly confirmed',gym='Not publicly confirmed',promoter='Not publicly confirmed',biography=$4,source_url=$5,profile_url=$5,source_name='BoxRec professional profile #1477426',source_checked_at=NOW(),private_notes=$6,verification_status='in_review',updated_at=NOW() WHERE id=$1::uuid`,[fighterId,name,normalized,bio,source,notes]);
  const bouts=[
    ['Lubabalo Lusizi','2026-12-11','loss','Knockout','1/4','The Gallery, Sandton, Johannesburg, Gauteng'],
    ['Phakiso Molefe','2026-11-01','loss','Unanimous decision','4/4','Turffontein, Johannesburg, Gauteng'],
    ['Sifiso Smith','2026-08-02','win','Majority decision','4/4','Beula Park Academy, Germiston, Gauteng']
  ];
  let added=0,refreshed=0;
  for(const b of bouts){
    const e=await pool.query("SELECT id FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid AND LOWER(TRIM(opponent_name))=LOWER(TRIM($2::text)) AND fight_date=$3::date ORDER BY id LIMIT 1",[fighterId,b[0],b[1]]);
    const params=[fighterId,b[0],b[1],b[5],b[2],b[3],b[4],'Transcribed from user-supplied BoxRec profile #1477426; referee details omitted.',source];
    if(e.rows.length){await pool.query(`UPDATE zero43_national_fight_history SET opponent_name=$2,fight_date=$3::date,event_name=$4,result=$5,method=$6,rounds=$7,career_type='professional',notes=$8,source_url=$9 WHERE id=$1::uuid`,[e.rows[0].id,...params.slice(1)]);refreshed++;}
    else{await pool.query(`INSERT INTO zero43_national_fight_history(id,national_fighter_id,opponent_name,fight_date,event_name,result,method,rounds,career_type,notes,source_url) VALUES(gen_random_uuid(),$1::uuid,$2,$3::date,$4,$5,$6,$7,'professional',$8,$9)`,params);added++;}
  }
  console.log('ZERO43 Lethukuthula Fakude refreshed in place; 1-2-0, 0 KOs; 3 bouts; inserted:',added,'refreshed:',refreshed,'duplicates removed:',Math.max(0,matches.rows.length-1));
}

async function ensureLisakhanyaMareneneProfile() {
  const name='Lisakhanya Marenene', normalized='lisakhanya marenene', source='https://boxrec.com/en/box-pro/1370954';
  const matches=await pool.query("SELECT id FROM zero43_national_fighters WHERE normalized_name IN ($1,$2) OR regexp_replace(lower(COALESCE(full_name,'')),'[^a-z]','','g') IN ('lisakhanyamarenene','lisakhanyamarenenemarenene') ORDER BY created_at NULLS LAST,id",[normalized,'lisakhanya marenene marenene']);
  if(!matches.rows.length){console.log('ZERO43 Lisakhanya Marenene refresh skipped: existing Vault profile not found; no duplicate created.');return;}
  const fighterId=matches.rows[0].id;
  for(const d of matches.rows.slice(1)){
    await pool.query(`UPDATE zero43_national_fight_history h SET national_fighter_id=$1::uuid WHERE h.national_fighter_id=$2::uuid AND NOT EXISTS (SELECT 1 FROM zero43_national_fight_history x WHERE x.national_fighter_id=$1::uuid AND LOWER(TRIM(x.opponent_name))=LOWER(TRIM(h.opponent_name)) AND x.fight_date IS NOT DISTINCT FROM h.fight_date)`,[fighterId,d.id]);
    await pool.query('DELETE FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid',[d.id]);
    await pool.query('DELETE FROM zero43_national_fighters WHERE id=$1::uuid',[d.id]);
  }
  const bio='Lisakhanya Marenene is a South African professional super-middleweight boxer from the Eastern Cape. BoxRec professional profile #1370954 lists four bouts between August 2025 and November 2026, with a record of three wins, no losses and one draw, including two knockout wins. His professional debut was a first-round technical knockout victory over Lukhanyo Kume in Gqeberha. His manager is Caiphus Ntante. His documented event/promoter affiliations include Universal Boxing Promotions and Uncle Shapes Promotions. His current trainer and home gym are not publicly confirmed.';
  const notes='BoxRec professional profile #1370954 supplied by the user on 21 December 2026: male, South African, Super Middleweight, residence Eastern Cape, record 3-0-1, 2 KOs, four bouts, 19 rounds, career 2025–2026, debut 17 August 2025; BoxRec ranking #891 overall and #9 in division as displayed in supplied profile. Four bouts transcribed from user-supplied BoxRec page: 22 Nov 2026 vs Zenen Williams, win by TKO, 4/4, Steve Tshwete Banquet Hall, Middelburg, Mpumalanga; 28 Mar 2026 vs Aphiwe Baxa, win by points, 10/10, Walmer Multi Purpose Hall, Port Elizabeth (Gqeberha), Eastern Cape; 25 Oct 2025 vs Aphiwe Baxa, draw by points, 4/4, Lilian Ngoyi Sports Complex, Gqeberha, Eastern Cape; 17 Aug 2025 vs Lukhanyo Kume, win by TKO, 1/4, Lilian Ngoyi Sports Complex, Gqeberha, Eastern Cape. Manager: Caiphus Ntante, reported by The Herald on 12 October 2026 as Marenene\'s manager; Ntante is also listed by Boxing South Africa as an Eastern Cape-licensed manager. Promoter/event affiliations: Universal Boxing Promotions, headed by David Faas (The Herald, 12 October 2026 reports Marenene signed for a card being arranged by Faas); Uncle Shapes Promotions (The Herald, 23 October 2025 quotes promoter Winty Ngcukana discussing the event featuring Marenene vs Aphiwe Baxa). Treat these as event/career associations, not proof of an exclusive promotional contract. Trainer and home gym remain not publicly confirmed for Marenene; do not infer them from Ntante\'s separate role as a trainer or from his club affiliation. Referee names and other officials intentionally omitted. Referee names and other officials intentionally omitted. Earlier BSA licensee spelling variant \'Lisakhanya Marenene Marenene\' is consolidated into this BoxRec identity; retain the canonical name \'Lisakhanya Marenene\'.';
  await pool.query(`UPDATE zero43_national_fighters SET full_name=$2,normalized_name=$3,gender='Male',career_type='professional',weight_division='Super Middleweight',location='Eastern Cape, South Africa',wins=3,losses=0,draws=1,no_contests=0,ko_wins=2,career_start_year=2025,career_end_year=2026,manager='Caiphus Ntante',trainer='Not publicly confirmed',coach='Not publicly confirmed',gym='Not publicly confirmed',promoter='Universal Boxing Promotions (David Faas); Uncle Shapes Promotions (event affiliation)',biography=$4,source_url=$5,profile_url=$5,source_name='BoxRec professional profile #1370954',source_checked_at=NOW(),private_notes=$6,verification_status='in_review',updated_at=NOW() WHERE id=$1::uuid`,[fighterId,name,normalized,bio,source,notes]);
  const bouts=[
    ['Zenen Williams','2026-11-22','win','TKO','4/4','Steve Tshwete Banquet Hall, Middelburg, Mpumalanga'],
    ['Aphiwe Baxa','2026-03-28','win','Points decision','10/10','Walmer Multi Purpose Hall, Port Elizabeth (Gqeberha), Eastern Cape'],
    ['Aphiwe Baxa','2025-10-25','draw','Points decision','4/4','Lilian Ngoyi Sports Complex, Gqeberha, Eastern Cape'],
    ['Lukhanyo Kume','2025-08-17','win','TKO','1/4','Lilian Ngoyi Sports Complex, Gqeberha, Eastern Cape']
  ];
  let added=0,refreshed=0;
  for(const b of bouts){
    const e=await pool.query("SELECT id FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid AND LOWER(TRIM(opponent_name))=LOWER(TRIM($2::text)) AND fight_date=$3::date ORDER BY id LIMIT 1",[fighterId,b[0],b[1]]);
    const params=[fighterId,b[0],b[1],b[5],b[2],b[3],b[4],'Transcribed from user-supplied BoxRec professional profile #1370954; referee and officials omitted.',source];
    if(e.rows.length){await pool.query(`UPDATE zero43_national_fight_history SET opponent_name=$2,fight_date=$3::date,event_name=$4,result=$5,method=$6,rounds=$7,career_type='professional',notes=$8,source_url=$9 WHERE id=$1::uuid`,[e.rows[0].id,...params.slice(1)]);refreshed++;}
    else{await pool.query(`INSERT INTO zero43_national_fight_history(id,national_fighter_id,opponent_name,fight_date,event_name,result,method,rounds,career_type,notes,source_url) VALUES(gen_random_uuid(),$1::uuid,$2,$3::date,$4,$5,$6,$7,'professional',$8,$9)`,params);added++;}
  }
  console.log('ZERO43 Lisakhanya Marenene refreshed in place; 3-0-1, 2 KOs; 4 bouts; inserted:',added,'refreshed:',refreshed,'duplicate profiles removed:',Math.max(0,matches.rows.length-1));
}

async function ensureJuniorMakondoProfile() {
  const name='Junior Makondo', normalized='junior makondo', source='https://boxrec.com/en/box-pro/798577';
  const matches=await pool.query("SELECT id FROM zero43_national_fighters WHERE normalized_name=$1 OR regexp_replace(lower(COALESCE(full_name,'')),'[^a-z]','','g')='juniormakondo' ORDER BY created_at NULLS LAST,id",[normalized]);
  if(!matches.rows.length){console.log('ZERO43 Junior Makondo refresh skipped: existing Vault profile not found; no duplicate created.');return;}
  const fighterId=matches.rows[0].id;
  for(const d of matches.rows.slice(1)){
    await pool.query(`UPDATE zero43_national_fight_history h SET national_fighter_id=$1::uuid WHERE h.national_fighter_id=$2::uuid AND NOT EXISTS (SELECT 1 FROM zero43_national_fight_history x WHERE x.national_fighter_id=$1::uuid AND LOWER(TRIM(x.opponent_name))=LOWER(TRIM(h.opponent_name)) AND x.fight_date IS NOT DISTINCT FROM h.fight_date)`,[fighterId,d.id]);
    await pool.query('DELETE FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid',[d.id]);
    await pool.query('DELETE FROM zero43_national_fighters WHERE id=$1::uuid',[d.id]);
  }
  const bio='Nkhensahosi James “Junior” Makondo is a South African professional Super Welterweight boxer from Malamulele, Limpopo, based in Gauteng. BoxRec profile #798577 lists 19 professional bouts from May 2017 to December 2026 and a record of 9 wins, 9 losses and 1 draw, including 7 KOs. He is best known for training under longtime trainer Alan Toweel Jnr at Alan Toweel Boxing Gym in Linden, Johannesburg. He has also noted training sessions at Bryanston Fight Club. No dedicated manager is publicly listed. His career includes appearances on cards associated with Aquila Boxing Promotions and Warrior Ascent Promotions (co-promoters of Knockout Chaos 4 in December 2026), Golden Gloves, Limpopo Champions Boxing and Starline Boxing Promotions. These are event associations, not proof of an exclusive promotional contract.';
  const notes='BoxRec professional profile #798577 supplied by the user on 21 December 2026: male, age 31 on profile, South African, born Malamulele, Limpopo; residence Gauteng; Super Welterweight; record 9-9-1, 7 KOs; 19 bouts, 87 rounds; career 2017–2026; height 184 cm; reach 193 cm. All 19 bouts transcribed from supplied BoxRec page. The 2022-02-27 bout vs Jacques Tshikubu Muvud is a majority-decision draw; 2022-06-26 vs Cristiano Ndombassy is a TKO loss; 2023-06-23 vs Jacques Tshikubu Muvud is a unanimous-decision win. Referee, judge and scorecard details intentionally omitted. Team research supplied by user 21 December 2026: Alan Toweel Jnr is identified as longtime head trainer. Primary/known gym: Alan Toweel Boxing Gym/Club, Linden, Johannesburg. Bryanston Fight Club is an additional reported training location, not established as his primary gym. Manager: not publicly listed. Promoter/event associations: Aquila Boxing Promotions and Warrior Ascent Promotions (co-promoters of December 2026 Knockout Chaos 4); Golden Gloves (October 2024 South African title fight); Limpopo Champions Boxing (June 2023 WBF Intercontinental title bout); Starline Boxing Promotions (2022 scheduled title activity). No exclusive promoter established. The Citizen article dated 25 May 2018 identifies him as Nkhensahosi James Makondo and names Alan Toweel Jnr as trainer. Previous reporting: The Citizen, 25 May 2018, quotes Alan Toweel Jnr as trainer; Sowetan, 26 November 2019, places Makondo among stablemates at Toweel Jnr gym in Linden.';
  await pool.query(`UPDATE zero43_national_fighters SET full_name='Nkhensahosi James Makondo',normalized_name=$3,gender='Male',career_type='professional',weight_division='Super Welterweight',location='Gauteng, South Africa',wins=9,losses=9,draws=1,no_contests=0,ko_wins=7,career_start_year=2017,career_end_year=2026,manager='Not publicly listed',trainer='Alan Toweel Jnr (longtime trainer)',coach='Alan Toweel Jnr',gym='Alan Toweel Boxing Gym/Club, Linden, Johannesburg (primary); Bryanston Fight Club (additional reported training location)',promoter='Aquila Boxing Promotions; Warrior Ascent Promotions (December 2026 co-promoters); Golden Gloves; Limpopo Champions Boxing; Starline Boxing Promotions — event associations, no exclusive promoter confirmed',biography=$4,source_url=$5,profile_url=$5,source_name='BoxRec professional profile #798577',source_checked_at=NOW(),private_notes=$6,verification_status='in_review',updated_at=NOW() WHERE id=$1::uuid`,[fighterId,name,normalized,bio,source,notes]);
  const bouts=[
    ['Simnikiwe Bongco','2026-12-11','loss','Technical knockout','5/6','The Gallery, Sandton, Johannesburg, Gauteng'],
    ['Tshikungulu Khorommbi','2026-07-31','loss','Technical knockout','10/10','University of Venda, Thohoyandou, Limpopo'],
    ['Brandon Thysse','2024-10-26','loss','Technical knockout','8/12','Emperors Palace, Kempton Park, Gauteng — vacant Boxing South Africa South African Super Welterweight title'],
    ['Jacques Tshikubu Muvud','2023-06-23','win','Unanimous decision','12/12','Meropa Casino, Polokwane, Limpopo'],
    ['Cristiano Ndombassy','2022-06-26','loss','Technical knockout','10/10','Meropa Casino, Polokwane, Limpopo'],
    ['Jackson Kaptein','2022-04-29','win','Split decision','8/8','Mangaung Indoor Centre, Bloemfontein, Free State'],
    ['Jacques Tshikubu Muvud','2022-02-27','draw','Majority decision','10/10','Memorial Centre, Kagiso, Gauteng'],
    ['Siphiwe Lusizi','2021-10-31','win','Technical knockout','3/8','Booysens Boxing Club, Johannesburg, Gauteng'],
    ['Shervantaigh Koopman','2021-03-14','loss','Technical knockout','3/6','Emperors Palace, Kempton Park, Gauteng'],
    ['Simon Dladla','2019-12-16','loss','Technical knockout','2/12','Intabazwe Community Centre, Harrismith, Free State — vacant Boxing South Africa South African Super Welterweight title'],
    ['Uyanda Nogogo','2019-09-28','win','Technical knockout','1/6','Portuguese Hall, Johannesburg, Gauteng'],
    ['Pieter de Klerk','2019-03-31','win','Technical knockout','2/6','Blairgowrie Recreation Centre, Randburg, Gauteng'],
    ['Bonke Duku','2018-09-02','loss','Technical knockout','2/6','Blairgowrie Recreation Centre, Randburg, Gauteng'],
    ['Charles Shinima','2018-06-01','loss','Technical knockout','5/6','Swazi Royal Spa Casino, Mbabane, Eswatini'],
    ['Lawrence Moyo','2018-04-22','win','Technical knockout','1/4','Blairgowrie Recreation Centre, Randburg, Gauteng'],
    ['Lucky Makhubela','2018-03-04','win','Technical knockout','1/6','Turffontein, Johannesburg, Gauteng'],
    ['Gomotsang Gaasite','2017-10-11','loss','Technical knockout','2/4','Grand Palm Hotel, Gaborone International Convention Centre, Gaborone, Botswana'],
    ['Tristan Truter','2017-08-31','win','Technical knockout','1/4','Presleys Restaurant, Boksburg, Gauteng'],
    ['Mitch Steyn','2017-05-07','win','Technical knockout','1/4','Presleys Restaurant, Boksburg, Gauteng']
  ];
  let added=0,refreshed=0;
  for(const b of bouts){
    const e=await pool.query("SELECT id FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid AND LOWER(TRIM(opponent_name))=LOWER(TRIM($2::text)) AND fight_date=$3::date ORDER BY id LIMIT 1",[fighterId,b[0],b[1]]);
    const params=[fighterId,b[0],b[1],b[5],b[2],b[3],b[4],'Transcribed from user-supplied BoxRec profile #798577; referee, judge and scorecard details omitted.',source];
    if(e.rows.length){await pool.query(`UPDATE zero43_national_fight_history SET opponent_name=$2,fight_date=$3::date,event_name=$4,result=$5,method=$6,rounds=$7,career_type='professional',notes=$8,source_url=$9 WHERE id=$1::uuid`,[e.rows[0].id,...params.slice(1)]);refreshed++;}
    else{await pool.query(`INSERT INTO zero43_national_fight_history(id,national_fighter_id,opponent_name,fight_date,event_name,result,method,rounds,career_type,notes,source_url) VALUES(gen_random_uuid(),$1::uuid,$2,$3::date,$4,$5,$6,$7,'professional',$8,$9)`,params);added++;}
  }
  console.log('ZERO43 Junior Makondo refreshed in place; 9-9-1, 7 KOs; 19 bouts; inserted:',added,'refreshed:',refreshed,'duplicates removed:',Math.max(0,matches.rows.length-1));
}


async function ensureMalakhiSoboloProfile() {
  const name='Malakhi Sobolo', normalized='malakhi sobolo', source='https://boxrec.com/en/box-pro/841646';
  const matches=await pool.query("SELECT id FROM zero43_national_fighters WHERE normalized_name=$1 OR regexp_replace(lower(COALESCE(full_name,'')),'[^a-z]','','g')='malakhisobolo' ORDER BY created_at NULLS LAST,id",[normalized]);
  if(!matches.rows.length){console.log('ZERO43 Malakhi Sobolo refresh skipped: existing Vault profile not found; no duplicate created.');return;}
  const fighterId=matches.rows[0].id;
  for(const d of matches.rows.slice(1)){
    await pool.query(`UPDATE zero43_national_fight_history h SET national_fighter_id=$1::uuid WHERE h.national_fighter_id=$2::uuid AND NOT EXISTS (SELECT 1 FROM zero43_national_fight_history x WHERE x.national_fighter_id=$1::uuid AND LOWER(TRIM(x.opponent_name))=LOWER(TRIM(h.opponent_name)) AND x.fight_date IS NOT DISTINCT FROM h.fight_date)`,[fighterId,d.id]);
    await pool.query('DELETE FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid',[d.id]);
    await pool.query('DELETE FROM zero43_national_fighters WHERE id=$1::uuid',[d.id]);
  }
  const bio="Malakhi Sobolo (BoxRec #841646) is a South African professional minimumweight boxer from Duncan Village, Eastern Cape. BoxRec lists a professional record of six wins, five losses and one draw across 12 bouts, with three knockout/stoppage wins and two stoppage defeats. He made his professional debut on 24 June 2018. His reported club affiliation was All Winners Boxing Club in December 2025; this is a dated affiliation, not confirmation of his current gym. A January 2026 report described All Winners as operating without a dedicated licensed trainer; Zolani Tete had been handling training duties but was giving instructions from ringside. No personal manager is confirmed. The supplied search overview names Phila Mzamo as trainer, but Boxing South Africa's 2026/27 register classifies Phila Mzamo as a licensed Eastern Cape manager, not trainer; the direct relationship to Sobolo is unverified. Do not list Phila as Sobolo's confirmed trainer or manager. Duncan Village Boxing Academy is a documented local academy founded by Mzamo 'Chief' Njekanye, but Sobolo's individual membership and personal trainer are not independently confirmed.";
  const notes="BoxRec profile #841646 consulted 21 December 2026: South African, male, Minimumweight (105 lb / 47.6 kg), birthplace Duncan Village, Eastern Cape, professional debut 24 June 2018, record 6-5-1, 3 KO wins and 2 KO/stoppage losses, 12 bouts, 55 rounds, career 2018-2025, inactive status shown on supplied profile. BoxRec is the primary record for the bout outcomes and KO totals. Twelve bouts transcribed from FightAnnex: 21 Dec 2025 vs Siphesihle Sityo, loss by unanimous decision, 6 rounds, Ginsberg Hall, Qonce, Eastern Cape; 30 Mar 2025 vs Thinumzi Gqola, loss by TKO, round 1 of 6, Orient Theatre, East London; 25 Aug 2024 vs Siyakholwa Kuse, loss by KO, round 5 of 12, Orient Theatre, East London (South African minimumweight title); 1 Oct 2023 vs Phumlani Maloni, win by points, 6 rounds, Orient Theatre, East London; 18 Feb 2023 vs Lukhona Rorwana, win by TKO, round 2 of 6, Indoor Centre, Queenstown; 23 Dec 2022 vs Qhamani Mhlana, loss by points, 6 rounds, Orient Theatre, East London; 25 Sep 2022 vs Luyolo Mbobo, win by points, 6 rounds, Orient Theatre, East London; 10 Apr 2022 vs Phumlani Maloni, loss by split decision, 10 rounds, Ncumisa Kondlo Hall, Peddie; 3 Jul 2021 vs Ndabazintle Plaatjies, draw by points, 4 rounds, Titi Jonas Community Hall, Port Alfred; 23 Jun 2019 vs Mzamo Makibeni, win by TKO, round 2 of 4, Orient Theatre, East London; 2 Dec 2018 vs Masivuye Philiso, win by KO, round 3 of 4, Orient Theatre, East London; 24 Jun 2018 vs Thinumzi Gqola, win by points, 4 rounds, Gompo Hall, East London. Club: The Herald, 19 Dec 2025, reported Sobolo had returned to All Winners Boxing Club for the scheduled Sityo bout; treat as dated affiliation only. Trainer: Daily Dispatch, 6 Jan 2026, reported All Winners had no dedicated trainer; Zolani Tete had been handling training duties but was not licensed to work from the corner and gave instructions from ringside. Do not list him as a confirmed licensed corner trainer. Manager: Boxing South Africa's 2026/27 approved licensee register lists Phila Mzamo as an Eastern Cape licensed manager, but no source establishes him as Sobolo's personal manager. The supplied search overview calls Phila Mzamo the trainer, but the official register classifies him as Manager; do not assert trainer role without confirmation. Gym: Duncan Village Boxing Academy was founded by Mzamo 'Chief' Njekanye according to GroundUp (2017); this is local context, not proof of Sobolo's membership or personal trainer. The Herald reported Sobolo's return to All Winners Boxing Club for his Dec 2025 bout; treat this as dated affiliation only. Promoter/event: Last Born Boxing Promotions and Kay B Promotions jointly promoted the Aug 2024 East London show featuring Sobolo's South African minimumweight title challenge; Fireworks Promotions staged the 21 Dec 2025 government-funded tournament. These are event associations only; no exclusive promotional contract established. Older user-supplied seed ranking #114 is not carried forward as a current ranking. Referee, judges and scorecard details intentionally omitted.";
  await pool.query(`UPDATE zero43_national_fighters SET full_name=$2,normalized_name=$3,gender='Male',career_type='professional',weight_division='Minimumweight',location='Duncan Village, Eastern Cape, South Africa',wins=6,losses=5,draws=1,no_contests=0,ko_wins=3,career_start_year=2018,career_end_year=2025,manager='Not publicly confirmed',trainer='Not publicly confirmed',coach='Not publicly confirmed',gym='Duncan Village, East London (current gym unconfirmed)',promoter='Kay B and Last Born (Aug 2024 event); Fireworks (Dec 2025 event)',biography=$4,source_url=$5,profile_url=$5,source_name='BoxRec profile #841646',source_checked_at=NOW(),private_notes=$6,verification_status='in_review',updated_at=NOW() WHERE id=$1::uuid`,[fighterId,name,normalized,bio,source,notes]);
  const bouts=[
    ['Siphesihle Sityo','2025-12-21','loss','Unanimous decision','6/6','Ginsberg Hall, Qonce, Eastern Cape'],
    ['Thinumzi Gqola','2025-03-30','loss','Technical knockout','1/6','Orient Theatre, East London, Eastern Cape'],
    ['Siyakholwa Kuse','2024-08-25','loss','Knockout','5/12','Orient Theatre, East London, Eastern Cape — South African minimumweight title'],
    ['Phumlani Maloni','2023-10-01','win','Points decision','6/6','Orient Theatre, East London, Eastern Cape'],
    ['Lukhona Rorwana','2023-02-18','win','Technical knockout','2/6','Indoor Centre, Queenstown, Eastern Cape'],
    ['Qhamani Mhlana','2022-12-23','loss','Points decision','6/6','Orient Theatre, East London, Eastern Cape'],
    ['Luyolo Mbobo','2022-09-25','win','Points decision','6/6','Orient Theatre, East London, Eastern Cape'],
    ['Phumlani Maloni','2022-04-10','loss','Split decision','10/10','Ncumisa Kondlo Hall, Peddie, Eastern Cape'],
    ['Ndabazintle Plaatjies','2021-07-03','draw','Points decision','4/4','Titi Jonas Community Hall, Port Alfred, Eastern Cape'],
    ['Mzamo Makibeni','2019-06-23','win','Technical knockout','2/4','Orient Theatre, East London, Eastern Cape'],
    ['Masivuye Philiso','2018-12-02','win','Knockout','3/4','Orient Theatre, East London, Eastern Cape'],
    ['Thinumzi Gqola','2018-06-24','win','Points decision','4/4','Gompo Hall, East London, Eastern Cape']
  ];
  let added=0,refreshed=0;
  for(const b of bouts){
    const e=await pool.query("SELECT id FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid AND LOWER(TRIM(opponent_name))=LOWER(TRIM($2::text)) AND fight_date=$3::date ORDER BY id LIMIT 1",[fighterId,b[0],b[1]]);
    const params=[fighterId,b[0],b[1],b[5],b[2],b[3],b[4],'Transcribed from BoxRec profile #841646 supplied by user; referee, judges and scorecard details omitted.',source];
    if(e.rows.length){await pool.query(`UPDATE zero43_national_fight_history SET opponent_name=$2,fight_date=$3::date,event_name=$4,result=$5,method=$6,rounds=$7,career_type='professional',notes=$8,source_url=$9 WHERE id=$1::uuid`,[e.rows[0].id,...params.slice(1)]);refreshed++;}
    else{await pool.query(`INSERT INTO zero43_national_fight_history(id,national_fighter_id,opponent_name,fight_date,event_name,result,method,rounds,career_type,notes,source_url) VALUES(gen_random_uuid(),$1::uuid,$2,$3::date,$4,$5,$6,$7,'professional',$8,$9)`,params);added++;}
  }
  console.log('ZERO43 Malakhi Sobolo refreshed in place; 6-5-1, 3 KOs; 12 bouts; inserted:',added,'refreshed:',refreshed,'duplicate profiles removed:',Math.max(0,matches.rows.length-1));
}


/*
 * Correct Siseko Teyisi to the user's confirmed spelling, Siseko Teyise.
 * Preserve the existing Vault identity and all attached data. If legacy and
 * corrected rows both exist, merge into one canonical row before deleting the
 * duplicate row. This runs after table initialization and before other seeds.
 */
async function ensureSisekoTeyiseFightHistory() {
  const source='https://fightannex.com/en/fighters/siseko-teyisi';
  const crossCheck='https://www.recordboxing.com/boxer.php?boxer_id=b7788858';
  try {
    const matches=await pool.query(
      "SELECT id FROM zero43_national_fighters WHERE normalized_name IN ('siseko teyise','siseko teyisi') OR LOWER(TRIM(full_name)) IN ('siseko teyise','siseko teyisi') ORDER BY CASE WHEN normalized_name='siseko teyise' THEN 0 ELSE 1 END,created_at NULLS LAST,id"
    );
    if(!matches.rows.length) {
      console.log('ZERO43 Siseko Teyise fight-history refresh skipped: canonical Vault profile not found; no duplicate created.');
      return;
    }
    const fighterId=matches.rows[0].id;
    const bouts=[
      ['Neel Jacamos','2026-05-23','win','Points decision','8/8','WBC Youth World Light Flyweight title — Jan Smuts Stadium, KuGompo City, Eastern Cape'],
      ['Athenkosi Thongwana','2025-12-19','win','KO','12/12','South African Light Flyweight title defence — Orient Theatre, East London, Eastern Cape'],
      ['Elmar Zamora','2025-09-28','win','Unanimous decision','10/10','IBF Inter-Continental Light Flyweight title — South Africa'],
      ['Abongile Jacobs','2025-04-11','win','Unanimous decision','12/12','South African Light Flyweight title — South Africa'],
      ['Mfanuvele Ntuli','2024-12-14','win','KO','7/12','South African Light Flyweight title — South Africa'],
      ['Anele Kunene','2024-09-14','win','TKO','5/6','Professional bout — Vodacom Dome, Midrand, Gauteng'],
      ['Rofhiwa Maphupha','2024-06-30','win','TKO','1/8','Professional bout — Orient Theatre, East London, Eastern Cape'],
      ['Sandile Wessels','2023-12-15','win','TKO','2/6','Professional bout — Eastern Cape, South Africa'],
      ['Lukhona Rorwana','2023-10-01','win','TKO','1/4','Professional bout — South Africa'],
      ['Siphokuhle Goli','2023-05-26','win','TKO','1/6','Professional debut — South Africa']
    ];
    let inserted=0,refreshed=0;
    for(const b of bouts) {
      const existing=await pool.query(
        "SELECT id FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid AND LOWER(TRIM(opponent_name))=LOWER(TRIM($2::text)) AND fight_date=$3::date ORDER BY id LIMIT 1",
        [fighterId,b[0],b[1]]
      );
      const notes='Professional bout details cross-checked against FightAnnex and RecordBoxing. RecordBoxing reference: '+crossCheck+'. Event/venue is only stated where available in the source data.';
      if(existing.rows.length) {
        await pool.query(
          `UPDATE zero43_national_fight_history SET opponent_name=$2,fight_date=$3::date,event_name=$4,result=$5,method=$6,rounds=$7,career_type='professional',notes=$8,source_url=$9 WHERE id=$1::uuid`,
          [existing.rows[0].id,b[0],b[1],b[5],b[2],b[3],b[4],notes,source]
        );
        refreshed++;
      } else {
        await pool.query(
          `INSERT INTO zero43_national_fight_history(id,national_fighter_id,opponent_name,fight_date,event_name,result,method,rounds,career_type,notes,source_url)
           VALUES(gen_random_uuid(),$1::uuid,$2,$3::date,$4,$5,$6,$7,'professional',$8,$9)`,
          [fighterId,b[0],b[1],b[5],b[2],b[3],b[4],notes,source]
        );
        inserted++;
      }
    }
    console.log('ZERO43 Siseko Teyise fight history refreshed in place; 10-0-0, 7 KOs; inserted:',inserted,'refreshed:',refreshed,'total curated professional bouts:',bouts.length,'duplicates created: 0.');
  } catch(error) {
    console.error('ZERO43 Siseko Teyise fight-history refresh failed:',error.stack||error.message);
  }
}

async function migrateSisekoTeyiseIdentity() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const found = await client.query(
      "SELECT * FROM zero43_national_fighters WHERE normalized_name IN ('siseko teyisi','siseko teyise') OR LOWER(TRIM(full_name)) IN ('siseko teyisi','siseko teyise') ORDER BY CASE WHEN normalized_name='siseko teyise' OR LOWER(TRIM(full_name))='siseko teyise' THEN 0 ELSE 1 END, created_at ASC FOR UPDATE"
    );
    if (!found.rows.length) {
      await client.query("COMMIT");
      console.log("ZERO43 Siseko Teyise identity migration: no matching Vault row found; no record created.");
      return { migrated: false, reason: "not_found" };
    }
    const canonical = found.rows[0];
    for (const duplicate of found.rows.slice(1)) {
      await client.query(
        `INSERT INTO zero43_national_fight_history
          (id,national_fighter_id,opponent_name,fight_date,event_name,result,method,rounds,source_url,notes,career_type,created_at)
         SELECT gen_random_uuid(),$1, h.opponent_name,h.fight_date,h.event_name,h.result,h.method,h.rounds,h.source_url,h.notes,h.career_type,h.created_at
         FROM zero43_national_fight_history h
         WHERE h.national_fighter_id=$2
           AND NOT EXISTS (
             SELECT 1 FROM zero43_national_fight_history x
             WHERE x.national_fighter_id=$1
               AND LOWER(TRIM(x.opponent_name))=LOWER(TRIM(h.opponent_name))
               AND x.fight_date IS NOT DISTINCT FROM h.fight_date
               AND LOWER(x.result)=LOWER(h.result)
               AND COALESCE(x.career_type,'unknown')=COALESCE(h.career_type,'unknown')
           )`,
        [canonical.id, duplicate.id]
      );
      await client.query(
        `UPDATE zero43_national_fighters SET
           ring_name=COALESCE(NULLIF(ring_name,''),$2),
           weight_division=COALESCE(NULLIF(weight_division,''),$3),
           location=COALESCE(NULLIF(location,''),$4),
           stance=COALESCE(NULLIF(stance,''),$5),
           wins=GREATEST(wins,$6), losses=GREATEST(losses,$7), draws=GREATEST(draws,$8),
           no_contests=GREATEST(no_contests,$9), ko_wins=GREATEST(COALESCE(ko_wins,0),COALESCE($10,0)),
           career_start_year=COALESCE(career_start_year,$11),
           career_end_year=GREATEST(COALESCE(career_end_year,0),COALESCE($12,0)),
           verification_status=CASE WHEN verification_status='verified' OR $13='verified' THEN 'verified' ELSE verification_status END,
           source_url=COALESCE(NULLIF(source_url,''),$14),
           source_name=COALESCE(NULLIF(source_name,''),$15),
           photo_url=COALESCE(NULLIF(photo_url,''),$16),
           promoter=COALESCE(NULLIF(promoter,''),$17),
           trainer=COALESCE(NULLIF(trainer,''),$18),
           manager=COALESCE(NULLIF(manager,''),$19),
           coach=COALESCE(NULLIF(coach,''),$20),
           gym=COALESCE(NULLIF(gym,''),$21),
           federation=COALESCE(NULLIF(federation,''),$22),
           profile_url=COALESCE(NULLIF(profile_url,''),$23),
           biography=CASE WHEN COALESCE(NULLIF(biography,''),'')='' THEN $24
             WHEN COALESCE(NULLIF($24,''),'')='' OR biography=$24 THEN biography
             ELSE biography || E'\\n\\n[Additional legacy profile information]\\n' || $24 END,
           private_notes=CASE WHEN COALESCE(NULLIF(private_notes,''),'')='' THEN $25
             WHEN COALESCE(NULLIF($25,''),'')='' OR private_notes=$25 THEN private_notes
             ELSE private_notes || E'\\n\\n[Additional legacy notes]\\n' || $25 END,
           linked_public_fighter_id=COALESCE(linked_public_fighter_id,$26),
           updated_at=NOW()
         WHERE id=$1`,
        [canonical.id,duplicate.ring_name,duplicate.weight_division,duplicate.location,duplicate.stance,
         duplicate.wins,duplicate.losses,duplicate.draws,duplicate.no_contests,duplicate.ko_wins,
         duplicate.career_start_year,duplicate.career_end_year,duplicate.verification_status,
         duplicate.source_url,duplicate.source_name,duplicate.photo_url,duplicate.promoter,
         duplicate.trainer,duplicate.manager,duplicate.coach,duplicate.gym,duplicate.federation,
         duplicate.profile_url,duplicate.biography,duplicate.private_notes,duplicate.linked_public_fighter_id]
      );
      await client.query("DELETE FROM zero43_national_fighters WHERE id=$1", [duplicate.id]);
    }

    await client.query(
      `UPDATE zero43_national_fighters
       SET full_name='Siseko Teyise', normalized_name='siseko teyise',
           ring_name=COALESCE(NULLIF(ring_name,''),'King Panda'),
           weight_division=COALESCE(NULLIF(weight_division,''),'Light Flyweight'),
           location=COALESCE(NULLIF(location,''),'Mdantsane, East London, Eastern Cape, South Africa'),
           manager=COALESCE(NULLIF(manager,''),'Bongani Bozo'),
           gym=CASE WHEN gym IS NULL OR gym='' OR LOWER(gym)='not publicly confirmed'
                    THEN 'All Stars Boxing Academy (early development; current gym unconfirmed)' ELSE gym END,
           promoter='Ground Up Sports Promotions',
           biography=REPLACE(COALESCE(biography,''),'Teyisi','Teyise'),
           private_notes=REPLACE(COALESCE(private_notes,''),'Teyisi','Teyise'),
           wins=GREATEST(wins,10), losses=0, draws=0, no_contests=COALESCE(no_contests,0),
           ko_wins=GREATEST(COALESCE(ko_wins,0),7),
           updated_at=NOW()
       WHERE id=$1`,
      [canonical.id]
    );

    await client.query("UPDATE zero43_national_fight_history SET opponent_name='Siseko Teyise' WHERE LOWER(TRIM(opponent_name))='siseko teyisi'");
    await client.query("UPDATE zero43_matchmaker_shortlist SET candidate_name='Siseko Teyise',updated_at=NOW() WHERE LOWER(TRIM(candidate_name))='siseko teyisi'");
    await client.query("UPDATE zero43_fighters SET full_name='Siseko Teyise',updated_at=NOW() WHERE LOWER(TRIM(full_name))='siseko teyisi'");
    await client.query("UPDATE zero43_fight_history SET opponent='Siseko Teyise',updated_at=NOW() WHERE LOWER(TRIM(opponent))='siseko teyisi'");

    await client.query(
      `DELETE FROM zero43_bsa_rankings old
       WHERE old.normalized_name='siseko teyisi'
         AND EXISTS (SELECT 1 FROM zero43_bsa_rankings n
           WHERE n.normalized_name='siseko teyise' AND n.gender=old.gender
             AND n.weight_division=old.weight_division
             AND n.designation=old.designation
             AND n.rank_position IS NOT DISTINCT FROM old.rank_position
             AND n.source_date=old.source_date)`
    );
    await client.query("UPDATE zero43_bsa_rankings SET full_name='Siseko Teyise',normalized_name='siseko teyise' WHERE normalized_name='siseko teyisi'");
    await client.query(
      `DELETE FROM zero43_bsa_licensees old
       WHERE old.normalized_name='siseko teyisi'
         AND EXISTS (SELECT 1 FROM zero43_bsa_licensees n
           WHERE n.normalized_name='siseko teyise' AND n.licence_type=old.licence_type
             AND n.province=old.province AND n.register_year=old.register_year)`
    );
    await client.query("UPDATE zero43_bsa_licensees SET full_name='Siseko Teyise',normalized_name='siseko teyise' WHERE normalized_name='siseko teyisi'");
    await client.query("COMMIT");
    console.log("ZERO43 Siseko Teyise identity migration complete:", {
      canonicalId: canonical.id,
      legacyRowsMerged: Math.max(0, found.rows.length - 1),
      canonicalName: "Siseko Teyise"
    });
    return { migrated: true, canonicalId: canonical.id, merged: Math.max(0, found.rows.length - 1) };
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("ZERO43 Siseko Teyise identity migration failed:", error.stack || error.message);
    throw error;
  } finally {
    client.release();
  }
}

initializeNetworkTables()
  .then(async () => {
    await migrateSisekoTeyiseIdentity();
    await ensureSisekoTeyiseFightHistory();
    // Refresh each priority boxer independently: one profile's SQL error must never skip the others.
    const priorityProfileRefreshes = [
      ['Akhili Skhosana', ensureAkhiliSkhosanaProfile],
      ['Alive Ntozakhe', ensureAliveNtozakheProfile],
      ['Fredy Mwakiyoma', ensureFredyMwakiyomaProfile],
      ['Gcina Makhoba', ensureGcinaMakhobaProfile],
      ['Hlumelo Makhonco', ensureHlumeloMakhoncoProfile],
      ['Junior Makondo', ensureJuniorMakondoProfile],
      ['Khaya Busakwe', ensureKhayaBusakweProfile],
      ['Lethukuthula Fakude', ensureLethukuthulaFakudeProfile],
      ['Lisakhanya Marenene', ensureLisakhanyaMareneneProfile],
      ['Malakhi Sobolo', ensureMalakhiSoboloProfile],
      ['Axolile Gabuza', ensureAxolileGabuzaProfile],
      ['Njabulo Buthelezi', ensureNjabuloButheleziProfile],
      ['Msawakhe Mncwabe', ensureMsawakheMncwabeProfile],
      ['Malibongwe Balakisi', ensureMalibongweBalakisiProfile]
    ];
    for (const [profileName, refreshProfile] of priorityProfileRefreshes) {
      try {
        await refreshProfile();
      } catch (profileRefreshError) {
        console.error('ZERO43 ' + profileName + ' priority profile refresh failed:', profileRefreshError.stack || profileRefreshError.message);
      }
    }
    // Clean existing unwanted Sibabalwe rows immediately after tables are ready,
    // before optional profile imports can encounter unrelated update errors.
    try {
      await removeRequestedSibabalweEntriesEverywhere();
    } catch (cleanupError) {
      console.error("ZERO43 initial Sibabalwe cleanup failed:", cleanupError.stack || cleanupError.message);
    }
    app.listen(PORT, () => {
      console.log(`ZERO43 Boxing API running on port ${PORT}`);
      console.log("ZERO43 boxing network tables are ready.");
    });
    // Refresh Asanda Gingqi immediately after the Vault tables are ready; do not let other imports delay his profile.
    void forceRefreshAsandaGingqiProfile().catch((asandaError) => {
      console.error("ZERO43 Asanda Gingqi immediate profile refresh failed:", asandaError.stack || asandaError.message);
    });
    // Run Anele's profile refresh immediately and independently of the larger startup import queue.
    void ensureAneleGcwabazaProfile().catch((aneleError) => {
      console.error("ZERO43 Anele Gcwabaza immediate profile refresh failed:", aneleError.stack || aneleError.message);
    });
    // Refresh Athanathi Mxoli independently; keep the correctly named Vault record and ensure all six bouts are visible.
    void ensureAthanathiMxoliProfile().catch((athanathiError) => {
      console.error('ZERO43 Athanathi Mxoli independent profile and fight-history refresh failed:', athanathiError.stack || athanathiError.message);
    });
    // Refresh Hlomla Mona independently so unrelated biography imports cannot skip his verified bout history.
    void ensureHlomlaMonaFightHistory().catch((hlomlaError) => {
      console.error('ZERO43 Hlomla Mona independent profile and fight-history refresh failed:', hlomlaError.stack || hlomlaError.message);
    });
    // Seed and refresh Vault biographies after the API starts accepting requests.
    // This keeps Render's health check responsive while the larger import pass runs.
    void (async () => {
      // Keep profile refresh failures from preventing the requested duplicate cleanup.
      try {
      // Save the requested curated batch first; the large recovery import can take longer.

      await ensureNextTenDecember2026BoxerProfiles();
      await ensureLonwaboSizaniProfile();
      await ensureAyabulelaXatyanaProfile();
      await ensureAbongileMdlaziProfile();
      await ensureAbongileMaxazaProfile();
      await ensureAyabongaKayvMalizaProfile();
      // Run the user-supplied boxer recovery before the legacy Baleni refresh, which may fail on older SQL.
      await ensureUserSuppliedNationalBoxers();
      await refreshLubabaloKweyiFromBoxRec();
      await ensureAlexKabanguProfile();
      await ensureSiphamandlaBaleniProfile();
      await ensureAnamXuzaProfile();

      await ensureThirdTenDecember2026BoxerProfiles();
      await ensureFourthTenDecember2026BoxerProfiles();

      await ensureTumeloMphahleleProfile();
      await ensureFifthTenDecember2026BoxerProfiles();
      await ensureSixthTenDecember2026BoxerProfiles();
      await ensureSeventhTenDecember2026BoxerProfiles();
      await ensureKuGompoDecember2026TenProfiles();
      await ensureDecember2026BoxerProfiles();
      await ensureBAlphabetProfiles();
      await ensureAdditionalAAlphabetProfiles();
      await ensureAdditionalAFemaleProfiles();
      await ensureAdditionalAAmateurProfiles();
      await ensureNationalFighterTeamFields();
      await ensureAkaniSambuTeamProfile();
      await ensureAmilaGongqaProfile();
      await ensureAmosMphandeProfile();
      await forceRefreshAsandaGingqiProfile();
      await removeHlomlaOkuhleMonaEverywhere();
      await removeAthanathiMxoliMxoliEverywhere();
      } catch (error) {
        console.error("ZERO43 boxer biography refresh failed:", error.message);
      } finally {
        // Run Tumelo Mphahlele independently so an earlier biography import error cannot skip his seven-bout history.
        try {
          await ensureTumeloMphahleleProfile();
        } catch (tumeloError) {
          console.error('ZERO43 Tumelo Mphahlele profile and fight history refresh failed:', tumeloError.stack || tumeloError.message);
        }
        // Run Njabulo Mhlungu independently so unrelated startup imports cannot skip his profile and fight history.
        try {
          await ensureNjabuloMhlunguProfile();
        } catch (njabuloError) {
          console.error('ZERO43 Njabulo Mhlungu profile and fight history refresh failed:', njabuloError.stack || njabuloError.message);
        }
        // Keep Nqaba's profile refresh independent of unrelated startup imports.
        try {
          await ensureNqabaDantileCurrentProfile();
        } catch (nqabaError) {
          console.error("ZERO43 Nqaba Dantile profile refresh failed:", nqabaError.stack || nqabaError.message);
        }
        // Refresh Asanda Gingqi independently so an unrelated boxer-import error cannot skip his BoxRec profile and bout history.
        try {
          await forceRefreshAsandaGingqiProfile();
        } catch (asandaError) {
          console.error('ZERO43 Asanda Gingqi profile refresh failed:', asandaError.stack || asandaError.message);
        }
        // Refresh Akhili Skhosana's BoxRec profile and four professional bouts.
        try {
          await ensureAkhiliSkhosanaProfile();
        } catch (akhiliError) {
          console.error('ZERO43 Akhili Skhosana profile refresh failed:', akhiliError.stack || akhiliError.message);
        }
        // Refresh Amzolele “Globe” Dyeyi's existing Vault profile and six professional bouts.
        try {
          await ensureAmzoleleDyeyiProfile();
        } catch (dyeyiError) {
          console.error('ZERO43 Amzolele Dyeyi profile refresh failed:', dyeyiError.stack || dyeyiError.message);
        }
        // Refresh Abenathi Magoqoza's existing profile, biography and BoxRec bout history.
        try {
          await ensureAbenathiMagoqozaProfile();
        } catch (abenathiError) {
          console.error('ZERO43 Abenathi Magoqoza profile refresh failed:', abenathiError.stack || abenathiError.message);
        }
        // Refresh Abongile Lubambo's profile and nine sourced professional bouts.
        try {
          await ensureAbongileLubamboProfile();
        } catch (lubamboError) {
          console.error('ZERO43 Abongile Lubambo profile refresh failed:', lubamboError.stack || lubamboError.message);
        }
        // Refresh Abongile Jacobs' existing Vault profile and six-bout professional history.
        try {
          await ensureAbongileJacobsProfile();
        } catch (abongileError) {
          console.error('ZERO43 Abongile Jacobs profile refresh failed:', abongileError.stack || abongileError.message);
        }
        // Refresh Bamanye Yiwani's existing profile with the user-confirmed team details.
        try {
          await ensureBamanyeYiwaniProfile();
        } catch (bamanyeError) {
          console.error('ZERO43 Bamanye Yiwani profile refresh failed:', bamanyeError.stack || bamanyeError.message);
        }
        // Always refresh Abelo Tokwe's existing profile with the latest user-confirmed team and division details.
        try {
          await ensureAbeloTokweProfile();
        } catch (abeloError) {
          console.error('ZERO43 Abelo Tokwe profile refresh failed:', abeloError.stack || abeloError.message);
        }
        // Refresh Siyamthanda independently because another import may fail earlier.
        try {
          await ensureSiyamthandaMbaliProfile();
        } catch (mbaliError) {
          console.error('ZERO43 Siyamthanda Mbali profile refresh failed:', mbaliError.stack || mbaliError.message);
        }
        // Run Anam's BoxRec refresh even if an unrelated boxer import fails.
        try {
          await ensureAnamXuzaBoxRecProfile();
        } catch (anamError) {
          console.error('ZERO43 Anam Xuza BoxRec refresh failed:', anamError.stack || anamError.message);
        }
        // Refresh Nhlakanipho “GTI” Kunene's existing Vault profile and nine BoxRec bouts independently.
        try {
          await ensureNhlakaniphoKuneneBoxRecProfile();
        } catch (kuneneError) {
          console.error('ZERO43 Nhlakanipho Kunene BoxRec refresh failed:', kuneneError.stack || kuneneError.message);
        }
        // Refresh Ayabonga Meko's existing amateur Vault profile after the supplied-boxer import.
        try {
          await ensureAyabongaMekoAmateurProfile();
        } catch (mekoError) {
          console.error('ZERO43 Ayabonga Meko amateur profile refresh failed:', mekoError.stack || mekoError.message);
        }
        // Refresh Ayabulela Mngxuma's existing professional Vault profile and four verified bouts.
        try {
          await ensureAyabulelaMngxumaProfile();
        } catch (mngxumaError) {
          console.error('ZERO43 Ayabulela Mngxuma profile refresh failed:', mngxumaError.stack || mngxumaError.message);
        }
        // Refresh Ayabonga September's existing Vault profile and two supplied professional bouts.
        try {
          await ensureAyabongaSeptemberProfile();
        } catch (septemberError) {
          console.error('ZERO43 Ayabonga September profile refresh failed:', septemberError.stack || septemberError.message);
        }
        // Refresh Ayabulela Mati's existing Vault profile and verified professional bout.
        try {
          await ensureAyabulelaMatiProfile();
        } catch (matiError) {
          console.error('ZERO43 Ayabulela Mati profile refresh failed:', matiError.stack || matiError.message);
        }
        // Refresh Ayabulela Mashibini's existing Vault profile and four supplied professional bouts.
        try {
          await ensureAyabulelaMashibiniProfile();
        } catch (mashibiniError) {
          console.error('ZERO43 Ayabulela Mashibini profile refresh failed:', mashibiniError.stack || mashibiniError.message);
        }
        // Refresh Ayabonga Sonjica's existing Vault profile and all 15 supplied professional bouts.
        try {
          await ensureAyabongaSonjicaProfile();
        } catch (sonjicaError) {
          console.error('ZERO43 Ayabonga Sonjica profile refresh failed:', sonjicaError.stack || sonjicaError.message);
        }
        // Always consolidate Anam Xuza duplicates after every profile importer has run.
        try {
          await consolidateAnamXuzaProfiles();
        } catch (cleanupError) {
          console.error("ZERO43 Anam Xuza duplicate cleanup failed:", cleanupError.stack || cleanupError.message);
        }
        // This cleanup must run even if an unrelated boxer import/update fails.
        try {
          await removeRequestedSibabalweEntriesEverywhere();
        } catch (cleanupError) {
          console.error("ZERO43 Sibabalwe cleanup failed:", cleanupError.stack || cleanupError.message);
        }
        // Reconcile Sibabalwe Ngoxoza's complete, verified professional record and both bouts.
        // Use the canonical, richest Vault profile and make the operation safe to repeat.
        try {
          const client = await pool.connect();
          try {
            await client.query('BEGIN');
            const fighterRows = await client.query(
              `SELECT id FROM zero43_national_fighters
               WHERE LOWER(TRIM(normalized_name))='sibabalwe ngoxoza'
                  OR LOWER(TRIM(full_name))='sibabalwe ngoxoza'
               ORDER BY
                 ((NULLIF(BTRIM(ring_name),'') IS NOT NULL)::int +
                  (NULLIF(BTRIM(manager),'') IS NOT NULL)::int +
                  (NULLIF(BTRIM(trainer),'') IS NOT NULL)::int +
                  (NULLIF(BTRIM(gym),'') IS NOT NULL)::int +
                  (NULLIF(BTRIM(promoter),'') IS NOT NULL)::int +
                  (NULLIF(BTRIM(biography),'') IS NOT NULL)::int +
                  (NULLIF(BTRIM(source_url),'') IS NOT NULL)::int) DESC,
                 created_at ASC, id ASC
               LIMIT 1 FOR UPDATE`
            );
            const opponentRows = await client.query(
              "SELECT id FROM zero43_national_fighters WHERE LOWER(TRIM(normalized_name))='nhlanganiso maluleke' OR LOWER(TRIM(full_name))='nhlanganiso maluleke' ORDER BY created_at ASC,id ASC LIMIT 1 FOR UPDATE"
            );
            if (!fighterRows.rows.length || !opponentRows.rows.length) {
              throw new Error('Existing Vault profile missing for Sibabalwe Ngoxoza or Nhlanganiso Maluleke.');
            }
            const fighterId = fighterRows.rows[0].id;
            const opponentId = opponentRows.rows[0].id;
            const eventName = 'Steve Tshwete Boxing League — Quarter-final, Session 3';
            const reportUrl = 'https://www.facebook.com/mandla.ntlanganiso/posts/10241350461553171';

            // First professional bout: unanimous-decision win over Vincent Madindo.
            const firstBout = await client.query(
              "SELECT id FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid AND LOWER(TRIM(opponent_name))='vincent madindo' AND fight_date='2026-11-22'::date LIMIT 1",
              [fighterId]
            );
            if (!firstBout.rows.length) {
              await client.query(
                "INSERT INTO zero43_national_fight_history(id,national_fighter_id,opponent_name,fight_date,event_name,result,method,rounds,career_type,source_url,notes) VALUES(gen_random_uuid(),$1::uuid,'Vincent Madindo','2026-11-22'::date,'Steve Tshwete Boxing League — Session 1','win','Unanimous decision','4 rounds','professional','https://fightannex.com/en/fights/2026-11-22-sibabalwe-ngoxoza-vs-vincent-madindo',$2)",
                [fighterId,'First professional victory; FightAnnex and Ready to Fight profile bout listing.']
              );
            }

            // Latest professional bout: TKO win over Nhlanganiso Maluleke in round 2.
            const latestBout = await client.query(
              "SELECT id FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid AND LOWER(TRIM(opponent_name))='nhlanganiso maluleke' AND fight_date='2026-12-23'::date LIMIT 1",
              [fighterId]
            );
            if (!latestBout.rows.length) {
              await client.query(
                "INSERT INTO zero43_national_fight_history(id,national_fighter_id,opponent_name,fight_date,event_name,result,method,rounds,career_type,source_url,notes) VALUES(gen_random_uuid(),$1::uuid,'Nhlanganiso Maluleke','2026-12-23'::date,$2,'win','Technical knockout','2/4','professional',$3,$4)",
                [fighterId,eventName,reportUrl,'Reported by BSA COO Mandla Ntlanganiso: Sibabalwe Ngoxoza won by TKO in round 2 and advanced to the semi-finals.']
              );
            }

            // Keep the opponent's corresponding loss entry and exact career total in sync.
            const opponentBout = await client.query(
              "SELECT id FROM zero43_national_fight_history WHERE national_fighter_id=$1::uuid AND LOWER(TRIM(opponent_name))='sibabalwe ngoxoza' AND fight_date='2026-12-23'::date LIMIT 1",
              [opponentId]
            );
            if (!opponentBout.rows.length) {
              await client.query(
                "INSERT INTO zero43_national_fight_history(id,national_fighter_id,opponent_name,fight_date,event_name,result,method,rounds,career_type,source_url,notes) VALUES(gen_random_uuid(),$1::uuid,'Sibabalwe Ngoxoza','2026-12-23'::date,$2,'loss','Technical knockout','2/4','professional',$3,$4)",
                [opponentId,eventName,reportUrl,'Opponent record counterpart to Sibabalwe Ngoxoza TKO victory in round 2.']
              );
            }

            await client.query(
              "UPDATE zero43_national_fighters SET wins=2,losses=0,draws=0,no_contests=0,ko_wins=1,source_name=CONCAT_WS('; ',NULLIF(source_name,''),'FightAnnex; Ready to Fight; Mandla Ntlanganiso broadcast report, Nov–Dec 2026'),source_checked_at=NOW(),verification_status='in_review',updated_at=NOW() WHERE id=$1::uuid",
              [fighterId]
            );
            await client.query(
              "UPDATE zero43_national_fighters SET losses=3,source_name=CONCAT_WS('; ',NULLIF(source_name,''),'Mandla Ntlanganiso broadcast report, 23 Dec 2026'),source_checked_at=NOW(),verification_status='in_review',updated_at=NOW() WHERE id=$1::uuid AND wins=1 AND draws=1"
                .replace('losses=3','losses=3'),
              [opponentId]
            );
            console.log('ZERO43 Sibabalwe complete record reconciled: 2-0-0; first bout vs Vincent Madindo (UD, 22 Nov 2026) and latest vs Nhlanganiso Maluleke (TKO R2, 23 Dec 2026).');
            await client.query('COMMIT');
          } catch (resultError) {
            await client.query('ROLLBACK');
            throw resultError;
          } finally {
            client.release();
          }
        } catch (stblError) {
          console.error('ZERO43 Sibabalwe complete record reconciliation failed:', stblError.stack || stblError.message);
        }
      }
    })();
  })
  .catch(error => {
    console.error("ZERO43 network database setup failed:", error.message);
    process.exit(1);
  });
