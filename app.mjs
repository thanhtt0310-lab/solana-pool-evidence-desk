import {analyze,validMint,EXAMPLE_MINT,syntheticExample} from './core.mjs';
const $=id=>document.getElementById(id);$('mint').value=EXAMPLE_MINT;
let lastLive=0,current=null,cooldown;
const text=(tag,value,className)=>{const el=document.createElement(tag);el.textContent=value;if(className)el.className=className;return el;};
function sourceLink(url,label){const a=text('a',label);a.href=url;a.target='_blank';a.rel='noreferrer';return a;}
function render(report,meta){
  current={report,meta};$('results').hidden=false;$('rows').replaceChildren();
  for(const k of ['total','quoteSide','excluded'])$(k).textContent=report.diagnostics[k];$('collisions').textContent=report.diagnostics.nameCollisions;
  $('provenance').textContent=`${meta.mode} · ${meta.fetchedAt?'Fetched at '+meta.fetchedAt:'Loaded at '+meta.loadedAt} · ${report.mint}`;
  $('source').replaceChildren();if(meta.sourceUrl)$('source').append(sourceLink(meta.sourceUrl,'Open the source API response'),document.createTextNode(' · '),sourceLink('https://www.coingecko.com/en/api','Powered by CoinGecko'));else $('source').textContent='Authored example. Every value is synthetic and is not a market observation.';
  $('empty').hidden=report.rows.length!==0;
  for(const r of report.rows){
    const tr=document.createElement('tr'),pool=document.createElement('td');pool.append(text('strong',r.name),text('small',r.dex));
    if(meta.sourceUrl&&validMint(r.address))pool.append(sourceLink('https://www.geckoterminal.com/solana/pools/'+encodeURIComponent(r.address),'Pool source ↗'));
    const detail=document.createElement('details');detail.append(text('summary','Inspect exact mints'),text('code','Base: '+r.baseMint),text('code','Quote: '+r.quoteMint));pool.append(detail);
    const side=document.createElement('td');side.append(text('span',r.side,r.side==='quote'?'badge quote':'badge'));
    const price=document.createElement('td');price.append(text('div',r.priceUsd===null?'Unavailable':r.priceUsd,'price'),text('small',r.priceField||'No unambiguous price field'));
    const evidence=document.createElement('td');
    if(r.status!=='ok')evidence.append(text('span',r.status.replaceAll('_',' '),'badge bad'));
    else if(r.side==='quote')evidence.append(text('span','Base-side price belongs to the other mint','badge quote'));
    else evidence.append(text('span','Exact mint match','badge'));
    if(r.sameSymbolDifferentMint)evidence.append(text('small','Same symbol, different mint: '+r.baseSymbol,'warn'));
    pool.dataset.label='Pool / DEX';side.dataset.label='Selected mint side';price.dataset.label='Selected token · USD';evidence.dataset.label='Evidence';
    tr.append(pool,side,price,evidence);$('rows').append(tr);
  }
}
function status(message,error=false){$('status').textContent=message;$('status').className='status'+(error?' error':'');}
$('inspect').addEventListener('click',async()=>{
  const mint=$('mint').value.trim();if(!validMint(mint)){current=null;$('results').hidden=true;status('Enter a valid Solana mint address.',true);return;}
  const remaining=60000-(Date.now()-lastLive);if(remaining>0){status(`Wait ${Math.ceil(remaining/1000)} seconds before the next live request.`,true);return;}
  const url='https://api.geckoterminal.com/api/v2/networks/solana/tokens/'+encodeURIComponent(mint)+'/pools?include=base_token%2Cquote_token%2Cdex&page=1';
  $('inspect').disabled=true;$('example').disabled=true;$('mint').disabled=true;lastLive=Date.now();clearTimeout(cooldown);status('Reading one public pool page…');
  try{
    const local=['localhost','127.0.0.1'].includes(location.hostname);
    const response=await fetch(local?'./api/pools?mint='+encodeURIComponent(mint):url,{credentials:'omit',redirect:'error',signal:AbortSignal.timeout(20000)});
    if(!response.ok)throw new Error(response.status===429?'Provider rate limit reached. Wait before requesting again.':`Provider returned HTTP ${response.status}. No automatic retry was made.`);
    const body=await response.json(),payload=local?body.payload:body,report=analyze(payload,mint);
    render(report,{mode:local?body.provenance.provider:'LIVE GECKOTERMINAL API',fetchedAt:local?body.provenance.fetchedAt:new Date().toISOString(),sourceUrl:local?body.provenance.sourceUrl:url});
    status(`Checked ${report.diagnostics.total} pools. ${report.diagnostics.quoteSide} require the quote-side price. Live refresh is available after 60 seconds.`);
  }catch(error){current=null;$('results').hidden=true;status(error.name==='TimeoutError'?'The provider timed out. Try again later.':error.message,true);}
  finally{$('example').disabled=false;$('mint').disabled=false;cooldown=setTimeout(()=>{$('inspect').disabled=false;},Math.max(0,60000-(Date.now()-lastLive)));}
});
$('example').addEventListener('click',()=>{const e=syntheticExample();$('mint').value=e.mint;render(analyze(e.payload,e.mint),{mode:'SYNTHETIC WALKTHROUGH',loadedAt:new Date().toISOString(),sourceUrl:null});status('Authored example loaded. Includes quote-side, symbol-collision, ambiguous and missing-price cases.');});
$('copy').addEventListener('click',async()=>{
  if(!current)return;const {report:r,meta:m}=current;
  const note=`Pool Evidence Desk\nMint: ${r.mint}\n${m.mode}; ${m.fetchedAt?'fetched '+m.fetchedAt:'example loaded '+m.loadedAt}\nReturned: ${r.diagnostics.total}; quote-side: ${r.diagnostics.quoteSide}; symbol collisions: ${r.diagnostics.nameCollisions}; need review: ${r.diagnostics.excluded}\nSource: ${m.sourceUrl||'Authored synthetic example'}\nPer-pool observation time unavailable. One returned page; no token-safety or execution assessment.\n${m.sourceUrl?'Powered by CoinGecko. On-chain data provided by GeckoTerminal.':'Authored synthetic data; no market provider request.'}`;
  try{await navigator.clipboard.writeText(note);status('Diagnostic note copied. Raw market data is not included.');}catch{status('Clipboard access was unavailable. The diagnostic summary remains visible above.',true);}
});
