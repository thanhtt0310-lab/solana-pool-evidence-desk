// Original deterministic transformations. API labels are presentation, never token identity.
export const EXAMPLE_MINT='2j5SaS7xy776qCBpyPQbZjyQSAtKiFgrwjfErthnW2ZM';
export function validMint(value){return typeof value==='string'&&/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value);}
function price(value){
  if(typeof value!=='string'||value.length>200||!/^(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(value))return null;
  const n=Number(value);return Number.isFinite(n)&&n>0?value:null;
}
export function analyze(payload,mint){
  if(!validMint(mint))throw new TypeError('Enter a Solana mint address using 32–44 base58 characters.');
  if(!payload||!Array.isArray(payload.data)||payload.data.length>100)throw new TypeError('The API did not return a bounded pool collection.');
  const included=new Map((Array.isArray(payload.included)?payload.included:[]).map(x=>[`${x.type}:${x.id}`,x.attributes||{}]));
  const selected='solana_'+mint;
  const rows=payload.data.map(pool=>{
    const a=pool.attributes||{},rel=pool.relationships||{};
    const baseId=rel.base_token?.data?.id,quoteId=rel.quote_token?.data?.id;
    const base=included.get('token:'+baseId)||{},quote=included.get('token:'+quoteId)||{};
    const isBase=baseId===selected,isQuote=quoteId===selected;
    const side=isBase&&isQuote?'ambiguous':isBase?'base':isQuote?'quote':'unrelated';
    const priceField=side==='base'?'base_token_price_usd':side==='quote'?'quote_token_price_usd':null;
    const priceUsd=priceField?price(a[priceField]):null;
    const status=side==='ambiguous'||side==='unrelated'?side:priceUsd===null?'missing_price':'ok';
    return {address:typeof a.address==='string'?a.address:String(pool.id||'').replace(/^solana_/,''),
      name:typeof a.name==='string'?a.name:'Unnamed pool',baseMint:typeof baseId==='string'?baseId.replace(/^solana_/,''):null,
      quoteMint:typeof quoteId==='string'?quoteId.replace(/^solana_/,''):null,
      baseSymbol:typeof base.symbol==='string'?base.symbol:'Unknown',quoteSymbol:typeof quote.symbol==='string'?quote.symbol:'Unknown',
      side,priceField,priceUsd,status,basePriceUsd:price(a.base_token_price_usd),
      sameSymbolDifferentMint:!!base.symbol&&base.symbol===quote.symbol&&baseId!==quoteId,
      dex:included.get('dex:'+rel.dex?.data?.id)?.name||rel.dex?.data?.id||'Unknown',
      reserveUsd:typeof a.reserve_in_usd==='string'?a.reserve_in_usd:null};
  });
  return {mint,rows,diagnostics:{total:rows.length,matched:rows.filter(r=>r.side==='base'||r.side==='quote').length,
    quoteSide:rows.filter(r=>r.side==='quote').length,excluded:rows.filter(r=>r.status!=='ok').length,
    nameCollisions:rows.filter(r=>r.sameSymbolDifferentMint).length}};
}
// Authored examples, not a snapshot of market prices.
export function syntheticExample(){
  const a='A'.repeat(32),b='B'.repeat(32),c='C'.repeat(32);
  const token=(m,s)=>({id:'solana_'+m,type:'token',attributes:{symbol:s}});
  const pool=(id,base,quote,bp,qp)=>({id:'solana_'+id,type:'pool',attributes:{address:id,name:'Authored example',base_token_price_usd:bp,quote_token_price_usd:qp,pool_created_at:'2020-01-01T00:00:00Z'},relationships:{base_token:{data:{id:'solana_'+base}},quote_token:{data:{id:'solana_'+quote}}}});
  return {mint:a,payload:{data:[pool('1'.repeat(32),a,b,'2','1'),pool('2'.repeat(32),b,a,'1','2.01'),pool('3'.repeat(32),a,c,'2.02','99'),pool('4'.repeat(32),a,a,'2','2'),pool('5'.repeat(32),a,b,null,'1')],included:[token(a,'ALPHA'),token(b,'USD'),token(c,'ALPHA')]}};
}
