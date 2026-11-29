global.window=undefined;
require('../js/datos.js'); require('../js/modelo.js');
const M=globalThis.Modelo, D=globalThis.Datos;
const k=+process.argv[2]||1.7;
const P=(o={})=>Object.assign({},M.BASE,{k},o);
const f=(x,d=1)=>x.toFixed(d);
const st=M.estadisticos(); console.log('GWA',st.media,st.mediana,st.desv,st.min,st.max);
let ids=M.aleatoria(6,P());
const opt=M.optimizar(ids,6,P()); const best=opt.ids;
console.log('opt',best.map(i=>'('+M.CELDAS[i].r+','+M.CELDAS[i].c+')').join(' '));
function row(p,ids){const e=M.evaluar(ids,p);return [f(e.energia,1),f(e.fp*100,2),f(e.lcoeMXN,2),e.recuperacion?f(e.recuperacion,2):null,f(e.co2,0),f(e.hogares,0),f(e.capexMXN/1e6,2)].join(' / ')}
console.log('k',k,'6T rho.91',row(P(),best));
console.log('6T rho1.225',row(P({rho:1.225}),best));
console.log('vFP20',M.velocidadParaFP(0.2,P()));
const sorted=[...best].sort((a,b)=>M.CELDAS[a].r-M.CELDAS[b].r||M.CELDAS[a].c-M.CELDAS[b].c);
const e=M.evaluar(best,P()), e2=M.evaluar(best,P({rho:1.225}));
best.forEach((id,i)=>console.log(M.CELDAS[id].r,M.CELDAS[id].c,f(e.turbinas[i].kW*0.9*8.76,1),f(e2.turbinas[i].kW*0.9*8.76,1)));
for(const n of [1,2,3,4,5,6,8,10]){const b=M.optimizar(M.aleatoria(n,P()),n,P()).ids;console.log('n',n,row(P(),b),'| mar',f(M.evaluar(b,P({rho:1.225})).energia,1));}
console.log('--- escenarios');
const pb=P(); const sc=[['Cons',{vMedia:pb.vMedia*0.9,rho:0.91,perdidas:15,capexUSD:pb.capexUSD*1.25,precio:pb.precio*0.8}],['Base',{}],['Opt',{vMedia:pb.vMedia*1.1,perdidas:7,capexUSD:pb.capexUSD*0.8,precio:pb.precio*1.5}]];
for(const [n,c] of sc){const q=Object.assign({},pb,c);const r=M.evaluar(best,q);console.log(n,f(r.energia,1),f(r.fp*100,2),f(r.lcoeMXN,2),r.recuperacion,f(q.rho,3));}
