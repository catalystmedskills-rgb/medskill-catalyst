/** The MedSkills Hub prototype's calendar styles. Applied inside a shadow root, so they and the admin's styles can't affect each other. */
export const CSS = String.raw`
:host{display:block}
:host{color-scheme:light dark;--bg:light-dark(#fff,#1a1a1a);--card:light-dark(#fff,#292929);--soft:light-dark(#f6f6f6,#292929);--sky:light-dark(#f0f0f0,#2d2d2d);--ink:light-dark(#222222,#f3f3f3);--mut:light-dark(#606060,#bebebe);--line:light-dark(#e2e2e2,#474747);--blue:light-dark(#525252,#c1c1c1);--onblue:light-dark(#fff,#181818);--navy:#282828;--mint:#b8b8b8;--ok:light-dark(#454545,#a7a7a7);--warn:light-dark(#474747,#bdbdbd);--bad:light-dark(#505050,#bababa);--badbg:light-dark(#f1f1f1,#272727);--warnbg:light-dark(#f0f0f0,#262626);--okbg:light-dark(#ebebeb,#272727);--sh:0 1px 2px #0a2a4314,0 6px 18px #0a2a430f;--g:max(20px,2.4vw)}
*{box-sizing:border-box;min-width:0}
[hidden]{display:none!important}
.page{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 'Plus Jakarta Sans',system-ui,sans-serif;overflow-x:clip}
h1,h2{font-family:Fraunces,Georgia,serif;font-weight:600;line-height:1.12;margin:0;letter-spacing:-.014em}
h1{font-size:clamp(27px,2.7vw,38px)}h2{font-size:21px}h3{font-size:15px;margin:0}p{margin:0}
button,input,select,textarea{font:inherit;color:inherit}
button{cursor:pointer;min-height:44px;border-radius:10px;border:1px solid var(--line);background:var(--card);padding:8px 16px;font-weight:600}
button:hover:not(:disabled){border-color:var(--blue)}
button.p{background:var(--blue);border-color:var(--blue);color:var(--onblue)}
button.bad{color:var(--bad)}
button.link{border:0;background:none;padding:0;min-height:0;color:inherit;text-decoration:underline;text-underline-offset:3px}
button.ic{width:44px;padding:0;display:inline-grid;place-items:center;flex:none;position:relative}
button:disabled{opacity:.5;cursor:not-allowed}
svg.i{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;flex:none}
:focus-visible{outline:3px solid var(--blue);outline-offset:2px}
input,select,textarea{width:100%;min-height:44px;padding:9px 12px;border:1px solid var(--line);border-radius:10px;background:var(--card)}
input[type=checkbox]{width:20px;height:20px;min-height:0;accent-color:var(--blue);flex:none;margin:0}
textarea{min-height:96px;resize:vertical}
a{color:var(--blue)}
.mut{color:var(--mut);font-size:14px}
.row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.between{justify-content:space-between}
.chan{display:grid;gap:2px}
.n{font-size:13px;font-weight:700;background:#ffffff24;border-radius:99px;padding:1px 8px}
.n.hot{background:#bdbdbd;color:#1e1e1e}
main{padding:0 var(--g) 70px}
.head{display:flex;flex-wrap:wrap;gap:12px 20px;align-items:center;justify-content:space-between;padding:24px 0 20px}
.head>div:first-child{flex:1 1 300px}
.head p{color:var(--mut);margin-top:6px}
main[data-tab=home] .head,.sky{background:var(--sky);margin-inline:calc(-1*var(--g));padding-inline:var(--g)}
main[data-tab=home] .head p{color:inherit}
.filters{display:flex;gap:8px}.filters input{width:210px}.filters select{width:160px}
.note{padding:11px 14px;border-radius:10px;background:var(--soft);font-size:15px}
#notice{margin:16px 0}
.note.bad{background:var(--badbg);color:var(--bad)}.note.warn{background:var(--warnbg);color:var(--warn)}
section{margin-bottom:34px}
.tag{display:inline-block;font-size:13px;font-weight:600;padding:2px 9px;border-radius:99px;background:var(--soft);white-space:nowrap}
.s-changes,.s-sending{background:var(--badbg);color:var(--bad)}.s-review{background:var(--warnbg);color:var(--warn)}.s-approved,.s-published{background:var(--okbg);color:var(--ok)}.s-scheduled{background:var(--blue);color:var(--onblue)}
.why{font-size:14px;font-weight:600;display:block}.red{color:var(--bad)}.amber{color:var(--warn)}.good{color:var(--ok)}.quiet{color:var(--mut)}
.pf{display:inline-grid;place-items:center;width:20px;height:20px;border-radius:5px;font:700 11px/1 system-ui,sans-serif;color:#fff;flex:none;vertical-align:middle}
.pf.LinkedIn{background:#666666}.pf.Instagram{background:#767676}.pf.YouTube{background:#525252}.pf.Facebook{background:#717171}
.mut .pf{margin-right:4px}
#x-more svg{stroke-width:3.5}
.sky{padding-block:2px 26px}
.week{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:22px 12px}
.wd{display:grid;gap:10px;align-content:start;border-radius:12px}
.wd>h3{display:flex;align-items:center;justify-content:space-between;min-height:30px;font-size:14px}
.wd.today>h3 span{background:var(--blue);color:var(--onblue);border-radius:99px;padding:2px 10px}
.wd.past>h3{color:var(--mut)}
.tile{display:block;width:100%;padding:0;text-align:left;border:1px solid transparent;border-radius:12px;overflow:hidden;background:var(--card);box-shadow:var(--sh);font-weight:400;font-size:13px;line-height:1.35}
.tile img,.tile .ph{display:block;width:100%;aspect-ratio:1;object-fit:cover;object-position:top}
.tile .ph{padding:12px;font:600 15px/1.25 Fraunces,Georgia,serif;overflow:hidden;overflow-wrap:anywhere;background:light-dark(#282828,#424242);color:#fff}
.tile .ph span{display:block;font:600 13px/1.3 'Plus Jakarta Sans',sans-serif;color:var(--mint);margin-bottom:7px}
.tile .ph b{display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden;font-weight:600}
.tile .ph.todo{background:none;color:var(--ink);border-bottom:2px dashed var(--line)}.tile .ph.todo span{color:var(--warn)}
.tile .ft{display:block;padding:9px 11px 10px}
.tile .ft b{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;margin-top:4px}
.tm{display:flex;align-items:center;gap:6px;font-weight:700}
.dot{font-weight:600;display:flex;gap:6px;align-items:center;margin-top:4px}
.dot::before{content:"";width:8px;height:8px;border-radius:50%;background:currentColor;flex:none}
.free{border:1.5px dashed var(--line);border-radius:12px;min-height:64px;color:var(--mut);font-size:14px;font-weight:500;background:none;width:100%}
.sky .free{border-color:light-dark(#c9c9c9,#575757)}
.more{font-size:13px;min-height:36px;padding:4px}
.pipe{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));border-bottom:1px solid var(--line);margin:0 calc(-1*var(--g)) 28px;padding-inline:var(--g)}
.pipe button{border:0;border-radius:0;background:none;text-align:left;padding:16px 14px;border-left:1px solid var(--line);font-size:14px;font-weight:500;color:var(--mut)}
.pipe button:first-child{border-left:0;padding-left:0}
.pipe b{display:block;font:600 30px/1.1 Fraunces,Georgia,serif;color:var(--ink)}
.pipe button:hover:not(:disabled) b{color:var(--blue)}
.pipe .hot b{color:var(--warn)}
.home{display:grid;grid-template-columns:minmax(0,1.6fr) minmax(280px,1fr);gap:8px 40px;align-items:start}
.item{display:grid;grid-template-columns:52px minmax(0,1fr) auto;gap:4px 14px;align-items:center;width:100%;text-align:left;border:0;border-bottom:1px solid var(--line);border-radius:0;background:none;padding:12px 6px;font-weight:400}
.item:hover:not(:disabled){background:var(--soft)}
.item b,.card b,.rev b{display:block;overflow-wrap:anywhere;line-height:1.35}
.th{width:52px;height:60px;border-radius:8px;object-fit:cover;object-position:top;display:grid;place-items:center;background:var(--sky);color:var(--ink);font-size:12px;font-weight:600;text-align:center;line-height:1.2;overflow:hidden;flex:none}
.list{margin-top:10px;border-top:1px solid var(--line)}
.agenda h2{margin:26px 0 0}
.task{display:flex;gap:12px;padding:12px 0;border-bottom:1px solid var(--line);align-items:flex-start}
.task input{margin-top:2px}.task b{display:block;line-height:1.4}.task.done b{text-decoration:line-through;color:var(--mut);font-weight:500}
.add{display:flex;gap:8px;margin-top:12px}.add button{flex:none}
.cal{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));border:solid var(--line);border-width:1px 0 0 1px}
.cal>*{border:solid var(--line);border-width:0 1px 1px 0;padding:7px}
.cal .dh{font-size:13px;font-weight:600;color:var(--mut)}
.day{min-height:126px}.day.past{background:var(--soft)}
.day>.d{display:flex;justify-content:space-between;align-items:center;font-size:14px;font-weight:600;min-height:30px}
.day.past>.d{color:var(--mut)}
.day.today>.d>span{background:var(--blue);color:var(--onblue);border-radius:99px;padding:2px 9px}
.plus{border:0;background:none;min-height:30px;width:30px;padding:0;color:var(--mut);font-size:19px;line-height:1;border-radius:8px;opacity:0}
:is(.day,.wd):hover .plus,.plus:focus-visible{opacity:1}.plus:hover{background:var(--soft);color:var(--blue)}
@media(hover:none){.plus{opacity:1}}
.drop{outline:3px solid var(--blue);outline-offset:-1px;background:var(--sky)!important}
[draggable=true]{cursor:grab}.drag{opacity:.4}
.chip{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:0 6px;width:100%;min-height:0;text-align:left;padding:6px;margin-top:6px;border-radius:8px;font-size:13px;line-height:1.3;font-weight:500}
.chip .x{grid-column:1;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere;margin-top:3px}
.chip img{grid-column:2;grid-row:1/3;width:34px;height:42px;object-fit:cover;object-position:top;border-radius:5px}
.chip .dot{grid-column:1/-1}
.seg{display:inline-flex;border:1px solid var(--line);border-radius:10px;padding:3px;gap:2px;background:var(--card)}
.seg button{border:0;min-height:38px;padding:4px 14px;border-radius:7px;background:none}
.seg button[aria-pressed=true]{background:var(--sky);color:var(--blue)}
.bar{display:flex;flex-wrap:wrap;gap:10px;justify-content:space-between;align-items:center;margin-bottom:16px}
.board{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(232px,1fr);gap:12px;overflow-x:auto;padding-bottom:14px;align-items:start}
.col{background:var(--soft);border-radius:14px;padding:12px 10px;min-height:220px}
.col h3{display:flex;justify-content:space-between;padding:0 4px 10px}
.card{display:block;width:100%;text-align:left;font-weight:400;padding:0;margin-bottom:10px;overflow:hidden;border-color:transparent;border-radius:12px;box-shadow:var(--sh)}
.card img{display:block;width:100%;aspect-ratio:4/3;object-fit:cover;object-position:top}
.card>span{display:block;padding:10px 12px 12px}
.card b{font-size:15px;margin:5px 0}
.prog{display:flex;gap:3px;margin-top:9px}.prog i{height:4px;flex:1;border-radius:9px;background:var(--line)}.prog i.y{background:var(--ok)}
.tbl{width:100%;border-collapse:collapse;font-size:15px}
.tbl th{font-size:13px;font-weight:600;color:var(--mut);text-align:left;padding:8px 10px;border-bottom:1px solid var(--line)}
.tbl td{padding:10px;border-bottom:1px solid var(--line);vertical-align:middle}
.tbl tr:hover td{background:var(--soft)}
.tbl .post{display:flex;gap:12px;align-items:center;border:0;background:none;padding:0;text-align:left;font-weight:600;line-height:1.35}
.tbl .num{text-align:right;font-variant-numeric:tabular-nums}
.bulk{position:sticky;bottom:16px;z-index:2;background:var(--navy);color:#fff;border-radius:14px;padding:12px 16px;margin-top:16px;display:flex;flex-wrap:wrap;gap:10px;align-items:center;box-shadow:0 10px 30px #0a2a4340}
.bulk input{width:170px;background:#fff;color:#222222}.bulk button{background:#464646;border-color:#666666;color:#fff}.bulk b{margin-right:auto}
.revs{display:grid;grid-template-columns:repeat(auto-fill,minmax(238px,1fr));gap:18px}
.rev{text-align:left;padding:0;overflow:hidden;font-weight:400;display:flex;flex-direction:column;border-radius:14px;box-shadow:var(--sh);border-color:transparent;background:var(--card)}
.rev img,.rev video,.rev .ph{width:100%;aspect-ratio:1;object-fit:cover;object-position:top;display:block;flex:none}
.rev .ph{background:light-dark(#282828,#424242);color:#fff;padding:20px;font:600 20px/1.3 Fraunces,Georgia,serif;display:grid;align-content:center;overflow:hidden;overflow-wrap:anywhere}
.rev>span:last-child{padding:12px 14px 14px;display:grid;gap:5px}
.idea{padding:18px;border-radius:14px;background:var(--soft);display:flex;flex-direction:column;gap:10px}
.idea p{white-space:pre-wrap;overflow-wrap:anywhere}.idea .row{margin-top:auto}
.idea h2{font-size:19px;overflow-wrap:anywhere}
.quick{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,3fr) 150px auto;gap:8px;margin-bottom:24px}
.empty{padding:52px 18px;text-align:center;background:var(--sky);border-radius:14px}
.empty p{margin-top:8px}.empty button{margin-top:16px}
.kpi{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:0;margin-bottom:26px}
.kpi div{padding:4px 18px;border-left:1px solid light-dark(#c9c9c9,#575757)}.kpi div:first-child{border:0;padding-left:0}
.kpi b{display:block;font:600 34px/1.15 Fraunces,Georgia,serif}
.hb{display:grid;grid-template-columns:minmax(0,1fr) 210px;gap:4px 18px;padding:12px 0;border-bottom:1px solid var(--line);align-items:center}
.hb .t{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-weight:600;line-height:1.4}
.hb .b{display:flex;align-items:center;gap:10px;font-weight:700;font-variant-numeric:tabular-nums}
.hb .b i{display:block;height:14px;border-radius:0 4px 4px 0;background:var(--blue);min-width:3px}
.set{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 48px;align-items:start}
.line{display:flex;gap:12px;align-items:center;justify-content:space-between;padding:13px 0;border-bottom:1px solid var(--line)}
.meter{height:10px;border-radius:9px;background:var(--line);overflow:hidden;margin:10px 0 6px}.meter i{display:block;height:100%;background:var(--blue)}
ol.steps{padding-left:20px;margin:10px 0}.steps li{margin-bottom:6px}
dialog{border:0;padding:0;background:var(--bg);color:var(--ink)}
dialog::backdrop{background:#04121fb8}
#post{width:min(1200px,calc(100vw - 32px));max-width:none;height:min(920px,calc(100dvh - 32px));max-height:none;margin:auto;border-radius:18px;overflow:hidden}
#post[open]{display:grid;grid-template-rows:auto minmax(0,1fr) auto}
.ph1{display:flex;gap:12px;align-items:center;justify-content:space-between;padding:12px 18px;border-bottom:1px solid var(--line)}
.ph1 h2{font-size:18px;font-family:inherit;font-weight:700;letter-spacing:0;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.ph1 .row{flex-wrap:nowrap;flex:none}
.pb{display:grid;grid-template-columns:minmax(0,1fr) 400px;overflow:hidden}
.pb>*{overflow:auto;padding:22px;overscroll-behavior:contain}
.stage{background:var(--sky)}
.pfoot{border-top:1px solid var(--line);padding:12px 18px calc(12px + env(safe-area-inset-bottom));background:var(--bg)}
.pfoot .row{justify-content:flex-end}
.pfoot p{margin-right:auto}
.steps5{display:grid;grid-template-columns:repeat(5,1fr);gap:4px;font-size:13px;font-weight:600;color:var(--mut)}
.steps5 span{border-top:4px solid var(--line);padding-top:6px}
.steps5 .y{border-color:var(--ok)}.steps5 .now{border-color:var(--blue);color:var(--ink)}
.ptabs{display:flex;gap:4px;border-bottom:1px solid var(--line);margin:0 -22px;padding:0 22px}
.ptabs button{border:0;background:none;border-radius:0;padding:8px 10px;border-bottom:3px solid transparent;color:var(--mut)}
.ptabs button[aria-selected=true]{color:var(--ink);border-color:var(--blue)}
.chk{list-style:none;margin:8px 0 0;padding:0;font-size:15px}.chk li{display:flex;gap:10px;padding:5px 0;align-items:center}
.chk i{width:20px;height:20px;border-radius:50%;border:2px solid var(--line);flex:none;display:grid;place-items:center;font:700 12px/1 system-ui;color:var(--bg)}.chk .y i{background:var(--ok);border-color:var(--ok)}
.chg{font-size:14px;overflow-wrap:anywhere;margin-top:8px;padding:10px 12px;background:var(--soft);border-radius:10px;white-space:pre-line;max-height:220px;overflow:auto}
.chg del{color:var(--bad)}.chg ins{color:var(--ok);text-decoration:none;font-weight:600}
.com{padding:12px 0;border-bottom:1px solid var(--line)}.com p{white-space:pre-wrap;overflow-wrap:anywhere;margin:3px 0 4px}.com.done p{color:var(--mut)}
.mock{background:var(--card);border-radius:14px;max-width:470px;margin:auto;overflow:hidden;box-shadow:var(--sh)}
.mock .mh{display:flex;gap:10px;align-items:center;padding:12px 14px;font-size:14px;line-height:1.35}
.cap{padding:4px 14px 14px;white-space:pre-wrap;overflow-wrap:anywhere;font-size:15px}
.slides{display:flex;overflow-x:auto;scroll-snap-type:x mandatory}
.slides>*{flex:0 0 100%;width:100%;scroll-snap-align:start;display:block}
.sbar{display:flex;justify-content:space-between;align-items:center;padding:8px 14px}
.sbar button{min-height:40px;padding:4px 14px}
.none{padding:44px 18px;text-align:center;background:var(--soft);color:var(--mut)}
.poll{padding:0 14px 14px;display:grid;gap:8px}.poll div{border:1px solid var(--blue);color:var(--blue);border-radius:99px;padding:7px 14px;text-align:center;font-weight:600;font-size:15px}
.below{max-width:470px;margin:20px auto 0}
.notes{margin:8px 0 0;padding-left:20px;font-size:15px}.notes li{margin-bottom:7px;white-space:pre-line;overflow-wrap:anywhere}
.info{display:grid;gap:18px;align-content:start}
.send{font-size:19px;font-weight:700;line-height:1.35}
.log{list-style:none;padding:0;margin:8px 0 0;font-size:14px}
.log li{position:relative;padding:0 0 14px 20px;overflow-wrap:anywhere}
.log li::before{content:"";position:absolute;left:2px;top:6px;width:9px;height:9px;border-radius:50%;background:var(--blue)}
.log li:not(:last-child)::after{content:"";position:absolute;left:6px;top:18px;bottom:-4px;width:1px;background:var(--line)}
label{display:block;font-size:14px;font-weight:600;margin-bottom:14px}
label>*{margin-top:5px;font-weight:400}
.two{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 12px}
.media{display:flex;flex-wrap:wrap;gap:8px;margin:6px 0 12px}
.media figure{margin:0;width:84px}.media img,.media video{width:84px;height:105px;object-fit:cover;border-radius:7px;display:block}
.media button{min-height:32px;font-size:13px;padding:2px;width:100%;margin-top:4px}
details{border-top:1px solid var(--line);padding-top:12px;margin-bottom:16px}summary{cursor:pointer;font-weight:600;min-height:32px}
details[open] summary{margin-bottom:10px}
#small{width:min(540px,calc(100vw - 32px));margin:auto;border-radius:16px;padding:22px;max-height:88dvh}
#small>*+*{margin-top:14px}
#toast{position:fixed;inset:auto auto 84px 50%;transform:translateX(-50%);background:var(--navy);color:#fff;padding:12px 18px;border-radius:10px;width:max-content;max-width:90vw;border:1px solid #6a6a6a;margin:0}
#toast button{color:var(--mint);margin-left:12px}
.new1::after{content:"";position:absolute;top:9px;right:10px;width:9px;height:9px;border-radius:50%;background:var(--bad)}
@media(max-width:1120px){.pb{grid-template-columns:minmax(0,1fr) 340px}.home{grid-template-columns:minmax(0,1fr)}.quick{grid-template-columns:1fr 1fr}}
@media(max-width:860px){
:host{--g:16px}
main{padding-bottom:96px}
.head{padding:18px 0 16px}
.filters{display:grid;grid-template-columns:1fr 1fr 44px;width:100%}.filters>:not(.ic){width:100%!important}.filters input{grid-column:1/-1}
main[data-tab=home] .filters{display:flex;width:auto}main[data-tab=home] .head{flex-wrap:nowrap;align-items:start}main[data-tab=home] .head>div:first-child{flex:1}
.sky .week{display:flex;overflow-x:auto;scroll-snap-type:x proximity;margin-inline:-16px;padding:0 16px 8px;scroll-padding:16px}.sky .wd{flex:none;grid-template-rows:auto auto;grid-auto-flow:column;grid-auto-columns:43vw;scroll-snap-align:start}.sky .wd>:not(h3){grid-row:2}
.pipe{grid-template-columns:repeat(3,1fr);padding-block:6px}.pipe button{padding:10px 8px;border:0}.pipe button:first-child{padding-left:8px}
.item{grid-template-columns:52px minmax(0,1fr)}.item>.tag{grid-column:2;justify-self:start}
.wide{display:none!important}
.tbl,.tbl tbody{display:block}.tbl thead{display:none}.tbl tr{display:grid;grid-template-columns:28px minmax(0,1fr);border-bottom:1px solid var(--line);padding:10px 0;align-items:center}.tbl td{border:0;padding:2px 0}.tbl td:nth-child(n+3){grid-column:2;font-size:14px}
.bulk{bottom:76px}.bulk b{width:100%}
.quick{grid-template-columns:1fr}.set{grid-template-columns:minmax(0,1fr)}
.kpi{grid-template-columns:1fr 1fr;gap:16px 0}.kpi div:nth-child(3){border:0;padding-left:0}.kpi b{font-size:28px}
.hb{grid-template-columns:minmax(0,1fr)}
#post{width:100vw;height:100dvh;border-radius:0}
.pb{display:block;overflow:auto}.pb>*{overflow:visible;padding:16px}.ptabs{margin:0 -16px;padding:0 16px}
.ph1{padding:8px 12px}.ph1 h2{font-size:16px;-webkit-line-clamp:1}
.pfoot .row{display:grid;grid-template-columns:repeat(auto-fit,minmax(96px,1fr))}.pfoot p{grid-column:1/-1}.pfoot button{padding:8px 6px}
}
@media(max-width:380px){.steps5{font-size:12px}}
:host{color-scheme:light;--bg:#fff;--ink:#232323;--navy:#222222;--blue:#434343;--mut:#666666;--line:#e4e4e4;--soft:#f7f7f7;--sky:#f6f6f6;--mint:#c0c0c0;--g:clamp(16px,2.1vw,36px);--sh:0 2px 5px #13351f09}
.page,button,input,textarea,select,h1,h2{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
.page{font-size:14px}h1{font-size:27px;letter-spacing:-.035em}h2{font-size:18px;letter-spacing:-.025em}button{border-radius:8px;font-weight:550}button:focus-visible{outline:3px solid #646464;outline-offset:1px}
.head{padding:27px 0 20px}.head p,.mut{font-size:13px}
.filters input,.filters select,.filters button,.bar button{min-height:38px;font-size:13px;border-radius:8px}
.filters input{width:176px}.filters select{width:139px}
.bar{margin-bottom:15px}.bar .mut{font-size:12px}.bar .seg{background:var(--soft);border-radius:9px}
.seg button{font-size:13px;min-height:32px;padding:5px 12px}
.seg button[aria-pressed=true]{color:var(--ink);background:#fff;box-shadow:0 1px 4px #18282022}
.cal{border-radius:12px;overflow:hidden;box-shadow:0 0 0 1px var(--line);border:0}
.cal .dh{text-align:center;font-size:12px;background:#fafafa;padding:9px}
.day{min-height:116px;padding:5px}.day>.d{font-weight:500;font-size:13px;padding-left:5px}
.day.today{background:#f8f8f8}.day.past{background:#fafafa}
.chip{background:#f7f7f7;color:var(--ink);border:1px solid #e8e8e8;border-radius:7px;padding:7px 8px;font-size:12px;min-height:44px}
.chip:hover:not(:disabled){border-color:#8c8c8c;background:#f5f5f5}
.chip .tm{font-size:11px;font-weight:600;gap:5px}.chip .x{line-height:1.4;margin:5px 0;font-weight:550}
.chip .dot{font-size:11px;line-height:1.4}.chip .pf{font-size:11px;width:17px;height:17px}
.chip img{height:33px;width:26px}.day .plus{min-height:26px}
@media(min-width:861px) and (max-width:1150px){.chip img,.bar .wide>.mut{display:none}.chip{padding:5px}.filters{flex-wrap:wrap}}
@media(max-width:860px){.head{padding:17px 0}.filters{flex-wrap:wrap;max-width:100%}.filters input,.filters select{width:auto;min-width:0;flex:1 1 116px;min-height:44px}h1{font-size:24px}.bar button{min-height:44px}.bar h2{font-size:16px}}#small{max-width:min(720px,95vw)}:host{color-scheme:light;--bg:#fff;--soft:#f7f7f7;--card:white;--sky:white;--blue:#191919;--navy:#1a1a1a;--ink:#1c1c1c;--mut:#6b6b6b;--line:#e8e8e8;--ok:#282828;--okbg:#f2f2f2;--mint:#fff;--warn:#4d4d4d;--warnbg:#f7f7f7;--sh:none}
.page{background:#fff;font:14px/1.48 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#1c1c1c}
.menuBar button{background:white;border:0;display:flex;align-items:center;gap:11px;text-align:left;padding:9px 12px;min-height:39px;font-weight:480;color:#4d4d4d;font-size:14px;width:100%}
.menuBar button[aria-current=page],.menuBar button:hover{color:#111;background:#f3f3f3;font-weight:600}
#main{max-width:1510px;margin:auto;padding:30px 3vw 60px}.menuBar button{font-size:13px;min-height:37px;border-radius:8px}
.menuBar .primary,button.primary,button.p{background:#1a1a1a!important;color:#fff!important;border-color:#1a1a1a!important}.pill{font-size:12px;font-style:normal;color:#4f4f4f;padding:4px 9px;border:1px solid var(--line);border-radius:6px}.menuBar{display:flex;align-items:center;gap:3px;overflow-x:auto;border-bottom:1px solid var(--line);padding-bottom:14px}.menuBar #nav{display:contents}.menuBar button{width:auto;white-space:nowrap;padding:7px 11px;gap:5px}.menuBar svg,.menuBar .n{display:none}.menuBar .primary{margin-left:auto;order:-1;margin-right:8px;margin-left:0}
#main .head{padding-top:22px}.day.today,.chip,.seg button[aria-pressed=true],.chip:hover:not(:disabled),.stage,.note,.day.past,.sky{background:white!important}.chip:hover:not(:disabled){border-color:#333}.chip{border-color:#dfdfdf}.chip .tm,.chip .dot{color:#585858}.pf.LinkedIn,.pf.Instagram,.pf.YouTube,.pf.Facebook{background:#222;color:white}.seg button[aria-pressed=true]{box-shadow:0 1px 4px #0002}.dot:before{background:#333!important}
#main .bar{flex-wrap:wrap}#main .head .filters{flex-wrap:wrap}.filters{max-width:100%}
#small{width:min(540px,94vw)}#small input{width:100%;margin:6px 0 14px}button:focus-visible{outline:2px solid #222!important}
@media(max-width:860px){#main{padding:22px 16px 60px}.menuBar{flex-wrap:wrap}.menuBar button{font-size:12px;padding:6px 9px}}
:host{--ink:#202238;--line:#e5e7ef;--mut:#62677d;--blue:#4e40ce;--soft:#f6f6fc}
.page{color:var(--ink);background:#fff}
button.p,.menuBar button.primary,button.primary{background:#5141cd!important;border-color:#5141cd!important;color:white!important}
button.primary:disabled{opacity:.48}
.pf.LinkedIn{background:#1265b0}.pf.Instagram{background:linear-gradient(145deg,#7440c9,#c42066 65%,#c34d19)}.pf.YouTube{background:#cd293a}.pf.Facebook{background:#2259c4}
.s-review{--tint:#fff1c7;--text:#804709;--pin:#efaa0b}
.s-changes,.s-sending{--tint:#ffe7eb;--text:#a82042;--pin:#e7466a}
.s-approved{--tint:#eee8ff;--text:#5833af;--pin:#8751ef}
.s-scheduled{--tint:#e1eeff;--text:#154da1;--pin:#317cf0}
.s-published{--tint:#dff4ff;--text:#045678;--pin:#009add}
.s-draft{--tint:#eff0f6;--text:#51566c;--pin:#8c94b1}
.s-make{--tint:#ffeadf;--text:#973809;--pin:#e16a31}
.tag[class],.dot[class]{background:var(--tint,#f2f2f6);color:var(--text,#343655)!important;border:0;border-radius:7px;font-weight:550;padding:4px 8px;max-width:100%}
.dot[class]{justify-self:start;font-size:11px;padding:3px 5px}.dot[class]:before{background:var(--pin,#737395)!important}
.chip:hover:not(:disabled){border-color:#9d91f7}
.menuBar button:focus-visible{outline:3px solid #7559df!important;outline-offset:2px}
#shell .pf,.page .pf{background:transparent!important;display:inline-flex;justify-content:center;align-items:center;width:20px;height:20px;vertical-align:middle}
.page .pf svg{display:block;width:100%;height:100%;flex-shrink:0}
.page .pf.LinkedIn{color:#0a66c2}.page .pf.Facebook{color:#0866ff}.page .pf.YouTube{color:#ff0033}.page .pf.Instagram{color:#d92771}
#shell .chip .pf{width:16px;height:16px}
#shell #chan{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
#shell #chan{margin:18px 0 4px}
#shell #chan button{background:white;display:inline-flex;align-items:center;gap:8px;font-size:13px;min-height:38px;padding:8px 11px;color:var(--ink)}
#chan .n{font-size:12px;font-weight:500;color:#676a80;padding:0}
#shell #chan button[aria-pressed=true]{background:#f4f2ff;border-color:#cbc5ff;color:#4635bc}
@media(max-width:760px){#shell #chan button{padding:7px 9px;min-height:42px}}
`;
