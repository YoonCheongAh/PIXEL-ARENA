// Cùng phong cách "arcade đêm" với trang chủ và Caro
export const STYLES = `
.tl{--bg:#0d0e1a;--surface:#181a2c;--surface2:#20233b;--line:#353a5c;--text:#f4f2ff;--dim:#b9bfdc;--ink:#07070f;
  --acc:#ff6f91;--green:#56e08a;--gold:#ffc83d;--red:#ff7088;
  width:100%;max-width:860px;margin:0 auto auto;padding:16px 16px 40px;color:var(--text);
  font-family:'VT323',ui-monospace,monospace;font-size:20px;line-height:1.2;letter-spacing:0;}
.tl *{box-sizing:border-box;}
.tl button,.tl input{font-family:inherit;letter-spacing:0;}
.tl h1,.tl h2,.tl th{font-weight:400;}
.tl :focus-visible{outline:3px solid #fff;outline-offset:4px;}
/* Khung khuyết góc kiểu pixel: 4 bóng đặc, không có bóng ở góc */
.tl-box,.tl-btn,.tl-inp,.tl-region,.tl-seat,.tl-table{--fc:var(--line);--glow:0 0 0 transparent;border:0;border-radius:0;
  box-shadow:0 -3px 0 var(--fc),0 3px 0 var(--fc),-3px 0 0 var(--fc),3px 0 0 var(--fc),var(--glow);}

.tl-hero{display:flex;flex-direction:column;align-items:center;gap:14px;padding:18px 0 26px;text-align:center;}
.tl-fan{display:flex;height:124px;}
.tl-fan>*{width:63px;margin:0 -12px;transform:translateY(calc(var(--i)*var(--i)*3px)) rotate(calc(var(--i)*9deg));}
/* VT323 vì Press Start 2P không có chữ "Ế" */
.tl-logo{margin-top:16px;font-size:clamp(64px,18vw,92px);line-height:.95;letter-spacing:2px;-webkit-text-stroke:2px currentColor;
  text-shadow:0 6px 0 #8c2a48,0 0 26px rgba(255,111,145,.6);}
.tl-sub{color:var(--dim);font-size:22px;}
.tl-box{background:var(--surface);padding:18px 20px 20px;margin-bottom:20px;}
.tl-box h2{font-size:26px;line-height:1;color:var(--gold);margin-bottom:14px;}
.tl-cols{display:grid;grid-template-columns:1fr 1fr;gap:20px;margin-bottom:20px;}
.tl-cols .tl-box{margin:0;}
.tl-label{display:block;color:var(--dim);margin-bottom:6px;}
.tl-inp{display:block;width:100%;min-height:46px;padding:8px 12px;font-size:22px;background:var(--bg);color:var(--text);outline:none;}
.tl-inp:focus{--fc:var(--acc);--glow:0 0 18px rgba(255,111,145,.35);}
.tl-inp::placeholder{color:#8f96b8;opacity:1;}
.tl-inp:disabled{background:var(--surface2);color:var(--dim);}
.tl .tl-code-inp{letter-spacing:4px;margin-bottom:16px;}
.tl-regions{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin:3px;}
.tl-region{display:flex;flex-direction:column;justify-content:flex-start;align-items:flex-start;padding:12px 14px;text-align:left;background:var(--bg);color:var(--text);cursor:pointer;}
.tl-region:disabled{cursor:default;}
.tl-region:hover:not(:disabled){--fc:var(--dim);}
.tl-region[aria-checked=true]{--fc:var(--acc);--glow:0 0 22px rgba(255,111,145,.35);background:#3a1626;}
.tl-region b{font-weight:400;font-size:26px;line-height:1.1;margin:8px 0 4px;}
.tl-region[aria-checked=true] b{color:var(--acc);}
.tl-region small{font-size:19px;line-height:1.1;color:var(--dim);}
.tl-mini{display:flex;padding-right:20px;}
.tl-mini>*{width:42px;margin-right:-20px;}

.tl-btn{display:inline-flex;align-items:center;justify-content:center;min-height:46px;padding:6px 18px;font-size:24px;line-height:1.1;
  background:var(--surface2);color:var(--text);cursor:pointer;}
.tl-btn:hover:not(:disabled){--fc:var(--dim);}
.tl-btn:active:not(:disabled){transform:translateY(3px);}
.tl-btn:disabled{color:#8f96b8;cursor:not-allowed;}
.tl-btn.pri:not(:disabled){--fc:#a53a57;background:var(--acc);color:var(--ink);}
.tl-btn.pri:hover:not(:disabled){--glow:0 0 24px rgba(255,111,145,.5);background:#ff8ea9;}
.tl-btn.wide{width:100%;}
.tl-btn.out{--fc:#7a2a40;background:transparent;color:var(--red);}
.tl-err{color:var(--red);font-size:22px;text-align:center;margin-bottom:20px;}
.tl-rules{width:100%;border-collapse:collapse;}
.tl-rules th,.tl-rules td{padding:7px 10px 7px 0;text-align:left;vertical-align:top;border-bottom:2px solid var(--surface2);line-height:1.1;}
.tl-rules thead th{color:var(--acc);font-size:22px;}
.tl-rules tbody th{color:var(--dim);white-space:nowrap;}
.tl summary{cursor:pointer;font-size:24px;line-height:32px;color:var(--gold);}
.tl details p{margin-top:12px;color:var(--dim);}

/* Phòng chờ */
.tl .tl-code{display:block;margin:0 auto;padding:8px 0 8px 8px;background:none;border:0;cursor:pointer;color:var(--acc);
  font-family:'Press Start 2P','VT323',monospace;font-size:clamp(26px,8vw,38px);letter-spacing:8px;text-shadow:0 4px 0 #8c2a48,0 0 26px rgba(255,111,145,.55);}
.tl-center{text-align:center;color:var(--dim);}
.tl-list{list-style:none;margin:16px 0;padding:0;}
.tl-list li{display:flex;align-items:center;gap:12px;min-height:56px;font-size:24px;}
.tl-list li.empty{color:#8f96b8;}
.tl-av{width:40px;height:40px;flex:none;display:grid;place-items:center;font-size:24px;background:var(--surface2);color:var(--dim);overflow:hidden;}
.tl-name{flex:1;min-width:0;overflow-wrap:anywhere;line-height:1.05;}
.tl-tag{flex:none;font-size:19px;padding:0 8px 2px;background:var(--surface2);color:var(--dim);}
.tl-actions{display:flex;flex-wrap:wrap;gap:16px;justify-content:center;align-items:center;}

/* Bàn chơi */
.tl-head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px;color:var(--dim);}
.tl-head .tl-btn{min-height:44px;font-size:21px;padding:4px 12px;}
.tl-seats{display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr));gap:14px;margin:3px 3px 16px;}
.tl-seat{position:relative;display:flex;align-items:center;gap:10px;padding:8px 10px 12px;background:var(--surface);min-width:0;}
.tl-seat.turn{--fc:var(--green);--glow:0 0 22px rgba(86,224,138,.35);}
.tl-seat.gone .tl-av,.tl-seat.gone .tl-count{opacity:.5;}
.tl-seat-info{flex:1;min-width:0;}
.tl-seat-name{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:22px;}
.tl-seat-sub{display:block;font-size:19px;line-height:1.05;color:var(--dim);white-space:nowrap;}
.tl-seat-sub.bad{color:var(--red);} .tl-seat-sub.go{color:var(--green);}
.tl-count{position:relative;flex:none;width:32px;}
.tl-count>:first-child{width:32px;}
.tl-count b{position:absolute;inset:0;display:grid;place-items:center;font-weight:400;font-size:28px;color:var(--ink);}
.tl-count.low b{color:#c81f45;}
.tl-time{position:absolute;left:0;right:0;bottom:0;height:5px;background:var(--bg);}
.tl-time i{display:block;height:100%;background:var(--green);transform-origin:left;}
.tl-time.low i{background:var(--red);}
.tl-table{--fc:#2d6b52;--glow:0 0 30px rgba(60,190,130,.16);position:relative;min-height:204px;padding:12px 14px;margin:0 3px 14px;
  display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;text-align:center;
  background:#10382b conic-gradient(#123d2f 25%,transparent 0 50%,#123d2f 0 75%,transparent 0) 0 0/16px 16px;}
.tl-who{color:#cfeadd;}
.tl-who b{font-weight:400;color:#fff;}
.tl-pile{display:flex;justify-content:center;align-items:center;min-height:120px;}
.tl-pile>*{width:84px;margin-left:calc(-1*var(--lap));animation:tlDrop .16s steps(4) both;}
.tl-pile>:first-child{margin-left:0;}
.tl-pile .borrowed{filter:brightness(.72);}
.tl-empty{color:#cfeadd;font-size:24px;}
.tl-laid{position:absolute;left:12px;top:8px;text-align:left;color:#cfeadd;}
.tl-laid div{display:flex;gap:3px;}
.tl-laid div>*{width:32px;}
.tl-msg{min-height:30px;margin-bottom:8px;font-size:24px;line-height:1.1;color:var(--gold);text-align:center;}
.tl-mine{margin:0 3px;}
.tl-hand{--cw:84px;--st:min(54px,calc((100vw - 50px - var(--cw))/12));display:grid;grid-template-columns:repeat(var(--k),var(--st));justify-content:center;
  padding:24px calc(var(--cw) - var(--st)) 0 0;min-height:148px;}
.tl-card{display:block;width:var(--cw);padding:0;background:none;border:0;cursor:pointer;transition:transform .1s steps(3);}
.tl-card:hover{transform:translateY(-5px);}
.tl-card[aria-pressed=true]{transform:translateY(-18px);filter:drop-shadow(0 0 8px var(--gold));}
.tl .tl-card:focus-visible{outline-offset:0;}
.tl-bar{display:flex;flex-wrap:wrap;gap:14px;justify-content:center;align-items:center;margin-top:18px;}
.tl-bar .pri{min-width:150px;}
.tl-hint{min-height:26px;margin-top:10px;text-align:center;color:var(--dim);}
.tl-check{display:inline-flex;align-items:center;gap:8px;min-height:44px;cursor:pointer;color:var(--gold);}
.tl-check input{width:24px;height:24px;accent-color:var(--acc);}

/* Kết quả ván */
.tl-end{--fc:#a53a57;--glow:0 0 34px rgba(255,111,145,.28);}
.tl-end h2{font-size:40px;text-align:center;color:var(--text);margin-bottom:6px;overflow-wrap:anywhere;}
.tl-end>p{text-align:center;font-size:22px;margin-bottom:14px;}
.tl-note{color:var(--gold);}
.tl-res{list-style:none;margin:0 0 18px;padding:0;}
.tl-res li{display:grid;grid-template-columns:40px minmax(0,1fr) auto 90px;gap:4px 12px;align-items:center;padding:10px 12px;background:var(--bg);margin-bottom:8px;}
.tl-res li.win{background:#3a1626;}
.tl-res .tl-name{font-size:24px;}
.tl-res small{display:block;font-size:19px;color:var(--dim);line-height:1.1;}
.tl-delta{font-size:30px;line-height:1;text-align:right;} .tl-delta.up{color:var(--green);} .tl-delta.down{color:var(--red);}
.tl-total{text-align:right;color:var(--dim);}
.tl-left{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:3px;}
.tl-left>*{width:42px;}
.tl-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;}
@keyframes tlDrop{from{transform:translateY(-24px);opacity:0}to{transform:none;opacity:1}}
@media(prefers-reduced-motion:reduce){.tl-pile>*{animation:none;}.tl-card{transition:none;}}
@media(max-width:760px){
  .tl{padding:12px 11px 32px;}
  .tl-cols{grid-template-columns:1fr;}
  /* 7 lá một hàng, mỗi lá hở khoảng 40–50px để chạm trúng */
  .tl-hand{--cw:63px;--st:min(52px,calc((100vw - 28px - var(--cw))/6));grid-template-columns:repeat(min(var(--k),7),var(--st));row-gap:4px;min-height:112px;padding-top:18px;}
  .tl-card[aria-pressed=true]{transform:translateY(-12px);}
  .tl-pile{min-height:90px;} .tl-pile>*{width:63px;}
  .tl-table{min-height:160px;padding:10px;}
  .tl-table.has-laid{padding-top:66px;}
  .tl-laid{display:flex;align-items:center;gap:8px;}
}
@media(max-width:560px){
  .tl-seats{gap:11px;}
  .tl-seats .tl-av{display:none;}
  .tl-seat{padding:6px 8px 11px;gap:6px;}
  .tl-seat-name{font-size:20px;} .tl-seat-sub{font-size:18px;}
  .tl-regions{gap:12px;} .tl-region{padding:10px;} .tl-region small{font-size:18px;}
  .tl-mini>*{width:32px;margin-right:-12px;}
  .tl-bar{gap:12px;} .tl-bar .pri{min-width:100px;} .tl-bar .tl-btn{padding:6px 12px;font-size:22px;}
  .tl-left>*{width:32px;}
  .tl-res li{grid-template-columns:40px minmax(0,1fr) auto;}
  .tl-total{grid-column:2/-1;}
}
`;
