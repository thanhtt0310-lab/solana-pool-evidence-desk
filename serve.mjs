import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {validMint} from './core.mjs';
const root=import.meta.dirname,port=Number(process.env.PORT||11763);
if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Invalid local port.');
const key=process.env.COINGECKO_API_KEY||'',plan=process.env.COINGECKO_PLAN||'demo';
if(!['demo','pro'].includes(plan))throw Error('COINGECKO_PLAN must be demo or pro.');
const provider=key?'LIVE COINGECKO '+plan.toUpperCase()+' API':'LIVE GECKOTERMINAL API';
const cache=new Map();let lastRequest=0,inFlight=false;
const allowed=new Map([['/','index.html'],['/index.html','index.html'],['/notices.html','notices.html'],['/core.mjs','core.mjs'],['/app.mjs','app.mjs']]);
const json=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(value));};
const server=http.createServer(async(req,res)=>{
  const hosts=new Set(['127.0.0.1:'+port,'localhost:'+port]);
  const origins=new Set(['http://127.0.0.1:'+port,'http://localhost:'+port]);
  if(!hosts.has(req.headers.host)||(req.headers.origin&&!origins.has(req.headers.origin))||req.headers['sec-fetch-site']==='cross-site'){
    res.writeHead(403);res.end('Local same-origin access only');return;
  }
  if(req.method!=='GET'){res.writeHead(405);res.end();return;}
  let url;try{url=new URL(req.url,'http://127.0.0.1:'+port);}catch{json(res,400,{error:'Invalid request target.'});return;}
  if(url.pathname==='/api/pools'){
    const mint=url.searchParams.get('mint');if(!validMint(mint)){json(res,400,{error:'Invalid mint.'});return;}
    const cached=cache.get(mint);if(cached&&Date.now()-cached.at<60000){json(res,200,cached.body);return;}
    if(inFlight||Date.now()-lastRequest<60000){json(res,429,{error:'Wait 60 seconds between live provider requests.'});return;}
    const base=key?(plan==='pro'?'https://pro-api.coingecko.com/api/v3/onchain':'https://api.coingecko.com/api/v3/onchain'):'https://api.geckoterminal.com/api/v2';
    const sourceUrl=base+'/networks/solana/tokens/'+encodeURIComponent(mint)+'/pools?include=base_token%2Cquote_token%2Cdex&page=1';
    lastRequest=Date.now();inFlight=true;
    try{
      const headers=key?{[plan==='pro'?'x-cg-pro-api-key':'x-cg-demo-api-key']:key}:{};
      const response=await fetch(sourceUrl,{headers,redirect:'error',signal:AbortSignal.timeout(15000)});
      if(!response.ok){json(res,response.status===429?429:502,{error:'Provider HTTP '+response.status+'. No retry.'});return;}
      const payload=await response.json();if(!Array.isArray(payload.data)||payload.data.length>100)throw Error('Invalid bounded collection.');
      const body={payload,provenance:{provider,sourceUrl,fetchedAt:new Date().toISOString()}};
      if(cache.size>=10)cache.delete(cache.keys().next().value);cache.set(mint,{at:Date.now(),body});json(res,200,body);
    }catch{json(res,502,{error:'Provider response unavailable. No retry.'});}
    finally{inFlight=false;}
    return;
  }
  const file=allowed.get(url.pathname);if(!file){res.writeHead(404);res.end('Not found');return;}
  try{const data=await fs.readFile(path.join(root,file));res.writeHead(200,{'Content-Type':file.endsWith('.html')?'text/html; charset=utf-8':'text/javascript; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(data);}catch{res.writeHead(500);res.end('Local file unavailable');}
});
server.listen(port,'127.0.0.1',()=>console.log(`Pool Evidence Desk: http://127.0.0.1:${port} (${provider}; no keys logged)`));
