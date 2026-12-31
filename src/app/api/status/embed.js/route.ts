import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

// Served as JS so anyone can drop
//   <script src="https://flypic.ai/api/status/embed.js" defer></script>
//   <div data-flypic-status></div>
// onto their page and get a self-refreshing status pill.
export async function GET() {
  const base = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, '') || 'https://flypic.ai';
  const body = `(function(){
  var COLORS={operational:"#10b981",maintenance:"#6366f1",degraded:"#eab308",partial_outage:"#f97316",major_outage:"#ef4444"};
  var LABELS={operational:"All systems operational",maintenance:"Under maintenance",degraded:"Degraded performance",partial_outage:"Partial outage",major_outage:"Major outage"};
  function render(el,s){
    var color=COLORS[s]||"#6b7280";
    var label=LABELS[s]||"Status unknown";
    el.innerHTML='<a href="${base}/status" target="_blank" rel="noopener" style="display:inline-flex;align-items:center;gap:8px;font:500 12px/1 system-ui,sans-serif;color:#6b7280;text-decoration:none"><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:'+color+';box-shadow:0 0 0 4px '+color+'22"></span>'+label+'</a>';
  }
  function load(){
    var els=document.querySelectorAll("[data-flypic-status]");
    if(!els.length)return;
    fetch("${base}/api/status/current?days=30",{cache:"no-store"}).then(function(r){return r.json();}).then(function(d){
      els.forEach(function(el){render(el,d.overall);});
    }).catch(function(){});
  }
  load();
  setInterval(load,60000);
})();`;
  return new NextResponse(body, {
    headers: {
      'Content-Type': 'application/javascript; charset=utf-8',
      'Cache-Control': 'public, max-age=300, s-maxage=300',
      'Access-Control-Allow-Origin': '*',
    },
  });
}
