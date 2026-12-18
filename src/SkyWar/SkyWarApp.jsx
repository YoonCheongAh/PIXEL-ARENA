import { useEffect, useRef, useState } from "react";
import { ref, onValue, onDisconnect, update } from "firebase/database";
import { db } from "../firebase";
import { useAuth } from "../auth/AuthContext";
import { readInviteRoom, useRoomUrlSync, copyInviteLink } from "../router";
import { loadFonts, useGameStyles, isSubmitEnter } from "../shared/gameUi";
import { ITEM_TYPES } from "./skyWarEngine";
import { SLOTS, TEAM_IDS, TEAM_MAX, COLOR_IDS, colorOf, teamInfo, onlineRoles, assignShips, lookOfShip, teamOf, shipName, kindOf, startProblem } from "./skyWarTeams";
import { DEFAULT_CFG, resetCfg, loadSavedCfg, saveCfgLocal, loadShipLocal, saveShipLocal } from "./skyWarConfig";
import SkyWarSettings from "./SkyWarSettings";
import PlanePicker from "./PlanePicker";
import {
  createSkyRoom, joinSkyRoom, listenSkyMeta, startMatch, leaveSkyRoom,
  setCfgField, setCfgAll, pickShip, setTeam, setTeamColor, randomTeams, MAX_PLAYERS,
} from "./skyWarService";
import SkyWarGame from "./SkyWarGame";
import PixelSprite from "./PixelSprite";
import ItemIcon from "./ItemIcon";
import { BitIcon, MapArt, CrownIcon, YouIcon } from "./SkyWarArt";
import { EMOTES, EMOTE_COLORS } from "./skyWarEmotes";
import MusicButton from "./MusicButton";
import { playMusic } from "./skyWarMusic";

// Font pixel có đủ dấu tiếng Việt (Press Start 2P chỉ dùng cho tên game, mã phòng, số)
loadFonts("https://fonts.googleapis.com/css2?family=VT323&display=swap");

const NAME_MAX = 40;
const NO_KEYBOARD = typeof window !== "undefined" && window.matchMedia?.("(hover: none) and (pointer: coarse)").matches;

const STYLES = `
.sw-root{--ink:#1a1e2e;--bg:#262c42;--panel:#3a4261;--panel2:#4a5377;--well:#252b40;--text:#fff;--dim:#cdd4e8;--acc:#ffbd20;
  width:100%;min-height:100%;color:var(--text);padding:24px 16px 40px;box-sizing:border-box;
  font-family:'VT323',ui-monospace,monospace;font-size:20px;line-height:1.25;
  background:var(--bg) conic-gradient(#2b324b 25%,transparent 0 50%,#2b324b 0 75%,transparent 0) 0 0/32px 32px;}
.sw-root *{box-sizing:border-box;}
.sw-root :focus-visible{outline:4px solid #fff;outline-offset:2px;}
.sw-wrap{max-width:900px;margin:0 auto;}

/* Khung nổi kiểu pixel: viền đậm, mép trên sáng, mép dưới tối, không bo góc */
.sw-card-box,.sw-slot,.sw-pcard,.sw-chip,.sw-card,.sw-settings,.sw-rules div,.sw-btn,.sw-icon-btn,.sw-code{
  border:4px solid var(--ink);border-radius:0;background:var(--panel);
  box-shadow:inset 0 4px 0 rgba(255,255,255,.13),inset 0 -4px 0 rgba(0,0,0,.22);}

/* Đầu trang: ảnh bản đồ thật với đội máy bay */
.sw-hero{position:relative;height:200px;margin:0 0 20px;border:4px solid var(--ink);overflow:hidden;display:grid;place-items:center;align-content:center;gap:10px;}
.sw-hero-map{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;image-rendering:pixelated;}
.sw-hero .px-sprite{position:absolute;filter:drop-shadow(10px 14px 0 rgba(20,24,48,.28));}
.sw-hero-fly{animation:swFly 2.4s steps(4) infinite alternate;}
.sw-title{position:relative;font-family:'Press Start 2P','VT323',monospace;font-weight:400;text-align:center;line-height:1.2;
  font-size:clamp(26px,6vw,48px);margin:0;color:#fff;
  text-shadow:4px 0 0 var(--ink),-4px 0 0 var(--ink),0 4px 0 var(--ink),0 -4px 0 var(--ink),4px 4px 0 var(--ink),-4px 4px 0 var(--ink),4px -4px 0 var(--ink),-4px -4px 0 var(--ink),0 10px 0 #de4b1e;}
.sw-sub{text-align:center;color:var(--dim);font-size:20px;margin:0 0 20px;}
.sw-hero .sw-sub{position:relative;margin:8px 12px 0;padding:2px 12px;background:var(--ink);color:#fff;}

.sw-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:16px;}
.sw-card-box{padding:20px;display:flex;flex-direction:column;align-items:stretch;}
.sw-card-box .sw-btn{margin-top:auto;}
.sw-card-box h2{font-size:28px;font-weight:400;line-height:1;margin:0 0 14px;color:var(--acc);}
.sw-label{display:block;font-size:19px;color:var(--dim);margin:0 0 6px;}
.sw-input,.sw-field-num{border:4px solid var(--ink);border-radius:0;background:var(--well);color:var(--text);font:inherit;}
.sw-input{width:100%;min-height:48px;padding:6px 12px;font-size:22px;margin-bottom:14px;}
.sw-input::placeholder{color:#97a1bf;}
.sw-input:focus,.sw-field-num:focus{border-color:var(--acc);outline:none;}
.sw-input.code{text-transform:uppercase;letter-spacing:.3em;}

.sw-btn{min-height:48px;padding:8px 18px;background:var(--panel2);color:var(--text);font:inherit;font-size:22px;line-height:1.1;cursor:pointer;}
.sw-btn:hover:not(:disabled){background:#5d6892;}
.sw-btn:active:not(:disabled),.sw-icon-btn:active,.sw-code:active{transform:translateY(4px);box-shadow:inset 0 4px 0 rgba(0,0,0,.25);}
.sw-btn:disabled{opacity:.5;cursor:not-allowed;}
.sw-btn-primary{background:var(--acc);color:var(--ink);box-shadow:inset 0 4px 0 #ffe39a,inset 0 -4px 0 #d08f00;}
.sw-btn-primary:hover:not(:disabled){background:#ffce52;}
.sw-btn-ghost{background:transparent;box-shadow:none;}
.sw-btn-block{width:100%;}
.sw-btn-sm{min-height:44px;padding:4px 12px;font-size:20px;}
.sw-error,.sw-note{margin:16px auto 0;max-width:900px;padding:10px 14px;border:4px solid var(--ink);font-size:20px;}
.sw-error{background:#a5321a;color:#fff;}
.sw-note{background:#ffe39a;color:var(--ink);}

.sw-rules{margin-top:20px;display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px;font-size:19px;color:var(--dim);}
.sw-rules div{padding:12px 14px;background:#30374f;}
.sw-rules b{color:var(--acc);font-weight:400;font-size:22px;}
.sw-rules ul{list-style:none;margin:4px 0 0;padding:0;}
.sw-rules li{display:flex;align-items:center;gap:8px;}
.sw-root kbd{display:inline-block;min-width:26px;padding:0 6px 2px;margin:0 1px;border:3px solid var(--ink);border-radius:0;
  background:#e8ebf5;color:var(--ink);font:400 18px/1.1 'VT323',monospace;text-align:center;box-shadow:inset 0 -3px 0 #afb3c5;}

/* Phòng chờ */
.sw-roomhead{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;margin-bottom:16px;}
.sw-code{display:flex;align-items:center;gap:14px;min-height:52px;padding:8px 16px;color:var(--text);font:inherit;cursor:pointer;}
.sw-code strong{font-family:'Press Start 2P',monospace;font-weight:400;font-size:20px;letter-spacing:.1em;color:var(--acc);}
.sw-code span{color:var(--dim);}
.sw-slots{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;list-style:none;padding:0;margin:0;}
.sw-slot{position:relative;display:flex;align-items:center;gap:12px;padding:8px 12px;height:92px;border-bottom-color:var(--pc);border-bottom-width:8px;}
.sw-slot.me,.sw-kind.on{background:var(--panel2);outline:4px solid var(--acc);outline-offset:0;}
.sw-slot-ship{flex:none;width:64px;height:64px;display:grid;place-items:center;}
.sw-slot-text{flex:1;min-width:0;}
.sw-slot-host{position:absolute;top:8px;right:8px;line-height:0;}
.sw-slot.empty{background:var(--well);box-shadow:none;}
.sw-slot.empty{justify-content:center;border-bottom-color:var(--ink);color:var(--dim);}
/* Chế độ chơi + hai cột phe */
.sw-modes{display:flex;flex-wrap:wrap;align-items:center;gap:12px;margin-bottom:12px;}
.sw-modes [role=radiogroup]{display:flex;}
.sw-modes [role=radio]{box-shadow:none;background:var(--well);}
.sw-modes [role=radio] + [role=radio]{margin-left:-4px;}
.sw-modes [role=radio][aria-checked=true]{background:var(--acc);color:var(--ink);opacity:1;}
.sw-teamcols{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:12px;}
.sw-teamcol{border:4px solid var(--ink);border-top:12px solid var(--tc);background:#30374f;padding:12px;}
.sw-teamcol-head{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:48px;margin-bottom:10px;}
.sw-teamcol-head h2{font-size:26px;font-weight:400;line-height:1;margin:0;}
.sw-teamcol-head small{font-size:19px;color:var(--dim);margin-left:8px;}
/* Chọn máy bay */
.sw-planes{display:grid;grid-template-columns:repeat(12,1fr);gap:6px;}
.sw-plane{display:grid;place-items:center;min-height:68px;padding:0;overflow:hidden;border:4px solid var(--ink);border-bottom:8px solid var(--pc);background:var(--well);cursor:pointer;}
.sw-planes.team{grid-template-columns:repeat(3,minmax(0,120px));}
.sw-colors{display:flex;gap:6px;margin-bottom:12px;}
.sw-color{width:48px;height:44px;border:4px solid var(--ink);background:var(--pc);cursor:pointer;position:relative;}
.sw-color.on{box-shadow:0 0 0 4px #fff;z-index:1;}
.sw-color:disabled{cursor:not-allowed;}
.sw-color.taken,.sw-color:disabled:not(.on){opacity:.35;}
.sw-color.taken::after{content:"";position:absolute;inset:0;background:linear-gradient(to top right,transparent 44%,var(--ink) 44% 56%,transparent 56%);}
.sw-plane:hover:not(:disabled){background:var(--panel2);}
.sw-plane.on{background:var(--panel2);box-shadow:0 0 0 4px var(--acc);position:relative;}
.sw-plane:disabled{cursor:not-allowed;}
.sw-plane:disabled .px-sprite{opacity:.5;filter:grayscale(1);}
@media (max-width:820px){.sw-planes:not(.team){grid-template-columns:repeat(6,1fr);}}
.sw-check{display:flex;align-items:center;gap:12px;min-height:48px;padding:8px 10px;margin-bottom:10px;background:#30374f;border:3px solid transparent;cursor:pointer;}
.sw-check.mod{border-color:var(--acc);}
.sw-check input{width:26px;height:26px;margin:0;flex:none;accent-color:var(--acc);}
.sw-check small{display:block;font-size:18px;color:var(--dim);}
.sw-slot-name,.sw-pname,.sw-stats-name{display:flex;align-items:center;gap:8px;}
.sw-slot-name svg,.sw-pname svg,.sw-stats-name svg,.sw-team-head svg{flex:none;}
.sw-slot-name span,.sw-pname > span:not(.sw-off){min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.sw-slot-name{font-size:22px;line-height:1.1;}
.sw-slot-name span{white-space:normal;overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;}
.sw-slot:has(.sw-slot-host) .sw-slot-name{padding-right:24px;}
.sw-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;}
.sw-slot-meta{font-size:19px;color:var(--dim);white-space:nowrap;}
.sw-slot-meta.off{color:#ffb09a;}
/* So sánh 3 kiểu máy bay */
.sw-kinds{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:12px;margin-top:16px;}
.sw-kind{padding:10px 12px 12px;background:#30374f;border:4px solid var(--ink);}
.sw-kind-head{display:flex;align-items:center;gap:10px;min-height:48px;}
.sw-kind h3{font-size:24px;font-weight:400;line-height:1;margin:0;color:#fff;}
.sw-kind.on h3{color:var(--acc);}
.sw-kind p,.sw-kind-off{margin:4px 0 8px;font-size:18px;line-height:1.15;color:var(--dim);}
.sw-kind p{min-height:42px;}
.sw-kind-off{margin:14px 0 0;}
.sw-kind dl{margin:0;display:grid;gap:4px;}
.sw-kind dl > div{display:grid;grid-template-columns:88px 1fr;align-items:center;gap:8px;font-size:19px;line-height:1.1;}
.sw-kind dt{color:var(--dim);}
.sw-kind dd{margin:0;display:flex;align-items:center;gap:8px;}
.sw-kind dd b{min-width:3.2ch;text-align:right;font-weight:400;}
.sw-kind dd small{width:4.2ch;text-align:right;font-size:18px;color:inherit;opacity:.85;}
.sw-kinds-note{margin:14px 0 -6px;font-size:19px;color:var(--dim);}
.sw-bar{flex:1;height:14px;border:3px solid var(--ink);background:var(--well);}
.sw-bar i{display:block;height:100%;background:#afb3c5;}
.sw-kind .up i{background:#b6d53c;}.sw-kind .up dd{color:#d6ec7c;}
.sw-kind .down i{background:#fc683b;}.sw-kind .down dd{color:#ffb09a;}
/* Thành tích cuối trận */
.sw-stats{width:100%;border-collapse:separate;border-spacing:0 4px;margin:8px 0;text-align:right;font-size:21px;line-height:1.1;}
.sw-stats th,.sw-stats td{font-weight:400;padding:4px 10px;}
.sw-stats thead th{font-size:18px;color:var(--dim);padding-bottom:0;}
.sw-stats th:first-child{text-align:left;}
.sw-stats tbody th,.sw-stats tbody td{background:#30374f;}
.sw-stats tbody th{border-left:10px solid var(--pc);}
.sw-stats tr.me th,.sw-stats tr.me td{background:var(--panel2);}
.sw-stats th small{display:block;font-size:18px;color:var(--acc);}
.sw-stats .sw-stats-wins{text-align:left;}
.sw-stats .sw-pips{max-width:114px;}
.sw-stats .sw-pips span{width:16px;height:16px;}
.sw-stats .sw-stats-team th{padding:6px 10px 2px;background:none;border:0;border-bottom:6px solid var(--pc);font-size:24px;}
.sw-stats-team th>span:first-child{display:flex;align-items:center;gap:12px;}
.sw-stats-team .sw-pips{max-width:none;}
.sw-ready{font-style:normal;font-size:17px;line-height:1;padding:2px 6px;color:var(--ink);background:#b6d53c;}
.sw-num{position:relative;display:inline-block;}
.sw-num-up{display:inline-block;font-weight:400;color:var(--acc);animation:swPop .3s steps(4);}
.sw-gain{position:absolute;left:100%;bottom:45%;font-size:17px;line-height:1;color:var(--acc);animation:swGain 1.3s steps(26) both;}
.sw-roomactions{display:flex;flex-wrap:wrap;gap:12px;margin-top:18px;align-items:center;}
.sw-wait{color:var(--dim);}

/* Màn chơi */
/* thu nhỏ theo chiều cao cửa sổ để luôn thấy trọn chiến trường (trừ thanh trên + bảng điểm) */
.sw-game{max-width:clamp(640px,calc((100dvh - 190px) * 16 / 9),1280px);margin:0 auto;}
.sw-game.teams{max-width:clamp(640px,calc((100dvh - 220px) * 16 / 9),1280px);}
.sw-team{flex:1 1 300px;min-width:0;border:4px solid var(--ink);border-top:8px solid var(--tc);background:#30374f;padding:4px 8px 8px;}
.sw-team-head{display:flex;align-items:center;gap:8px;margin-bottom:4px;}
.sw-team-head .sw-pips{margin-left:auto;}
.sw-team-cards{display:flex;flex-wrap:wrap;gap:6px;}
.sw-team .sw-pcard{flex:1 1 130px;min-width:0;padding:4px 8px;}
.sw-team-label{color:#fff;background:var(--ink);border-left:12px solid var(--tc);padding:0 14px;font-size:clamp(18px,2.2vw,26px);}
.sw-scorebar{display:flex;flex-wrap:wrap;gap:8px;align-items:stretch;margin-bottom:10px;}
.sw-pcard{flex:1 1 190px;display:flex;align-items:center;gap:10px;padding:8px 10px;border-bottom-color:var(--pc);}
.sw-pcard.me{background:var(--panel2);outline:4px solid var(--acc);outline-offset:-4px;}
.sw-pcard.dead{opacity:.5;}
.sw-av{width:40px;height:40px;border-radius:0;border:3px solid var(--ink);display:grid;place-items:center;background:var(--pc);color:var(--ink);font-size:24px;flex:none;}
.sw-pilot{background:var(--well);}
.sw-pinfo{flex:1;min-width:0;}
.sw-pname{line-height:1.1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.sw-off{font-size:17px;padding:0 5px;}
.sw-off{background:#a5321a;}
.sw-hp{height:14px;border:3px solid var(--ink);background:var(--well);margin:3px 0;overflow:hidden;}
.sw-hp-fill{height:100%;background:linear-gradient(#d6ec7c 40%,#92b115 0);transform-origin:left;transition:transform .15s steps(3);}
.sw-pips{display:flex;flex-wrap:wrap;gap:3px;}
.sw-pips span{width:12px;height:12px;border:3px solid var(--ink);background:var(--well);}
.sw-pips span.on,.sw-pips span.new{background:var(--pc);}
.sw-pips span.new{animation:swFill .5s steps(6) 1.8s both;}
@media (prefers-reduced-motion:no-preference){.sw-pips span.drain{animation:swDrain .4s steps(5) both;}}
.sw-lowhp{position:absolute;inset:0;pointer-events:none;box-shadow:inset 0 0 0 6px rgba(222,75,30,.75),inset 0 0 0 14px rgba(222,75,30,.45),inset 0 0 0 26px rgba(222,75,30,.22);animation:swThrob 1.2s steps(6) infinite;}
.sw-restart{position:absolute;inset:0;pointer-events:none;z-index:2;}
.sw-restart-tiles{position:absolute;inset:0;display:grid;grid-template-columns:repeat(16,1fr);grid-template-rows:repeat(9,1fr);}
.sw-restart-tiles i{background:#12142a;margin:-1px;animation:swOpen .35s steps(5) both;}
.sw-restart-title{position:absolute;inset:0;display:grid;place-items:center;align-content:center;gap:10px;color:#fff;font-size:26px;line-height:1;animation:swPop .3s steps(4),swGone .15s steps(3) 1.05s forwards;}
.sw-restart-title strong{font-weight:400;font-size:clamp(40px,7vw,76px);color:var(--acc);}
.sw-restart-title svg{animation:swSpin .8s steps(8);}
.sw-hero-music{position:absolute;top:10px;right:10px;z-index:2;}
.sw-icon-btn{width:52px;min-height:48px;color:var(--text);display:grid;place-items:center;cursor:pointer;}
.sw-stage{position:relative;overflow:hidden;border:4px solid var(--ink);aspect-ratio:16/9;background:#8bd3e6;}
.sw-stage{user-select:none;-webkit-user-select:none;}
.sw-lockhint{position:absolute;left:50%;bottom:12px;transform:translateX(-50%);border:3px solid var(--acc);white-space:nowrap;z-index:1;}
.sw-root .sw-canvas:focus{outline:none;}
.sw-canvas{display:block;width:100%;height:100%;cursor:none;touch-action:none;}
.sw-chip{display:flex;align-items:center;gap:8px;padding:8px 14px;font-size:22px;}
.sw-chip strong{color:var(--acc);font-weight:400;font-size:26px;}
.sw-feed{position:absolute;top:10px;right:10px;display:flex;flex-direction:column;gap:4px;align-items:flex-end;pointer-events:none;}
.sw-feed-row{background:rgba(26,30,46,.85);padding:2px 10px;color:#fff;animation:swIn .2s steps(3);}
.sw-effects{position:absolute;bottom:10px;left:10px;display:flex;align-items:center;gap:6px;pointer-events:none;}
.sw-effects > span{display:flex;align-items:center;gap:6px;background:rgba(26,30,46,.88);border:3px solid var(--ic);color:#fff;padding:2px 10px 2px 6px;}
.sw-effects .sw-ammo{border-color:var(--ink);padding:2px 12px 2px 4px;}
/* máy bay của mình đang ở ngay dưới HUD → làm mờ HUD */
.sw-effects.under,.sw-feed.under,.sw-top.under{opacity:.3;}
.sw-ammo-n{font-size:34px;font-weight:400;line-height:1;min-width:2ch;}
.sw-ammo-max{font-size:20px;color:var(--dim);align-self:flex-end;margin-bottom:2px;}
.sw-effects .sw-ammo.low .sw-ammo-n{color:#ffe066;}
.sw-effects .sw-ammo.empty{background:#8e2a15;border-color:#fc683b;}
.sw-effects .sw-ammo.empty .sw-bullet-ic{opacity:.45;filter:grayscale(1);}
.sw-overlay{position:absolute;inset:0;display:grid;place-items:center;background:rgba(26,30,46,.6);}
.sw-replay{position:absolute;inset:0 0 auto;height:6.12%;min-height:34px;padding:0 10px;display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:10px;color:#fff;background:#12142a;}
.sw-replay strong{font-weight:400;font-size:clamp(20px,2.4vw,30px);color:var(--acc);line-height:1;}
.sw-replay-tag{color:#ff8a5c;font-size:24px;line-height:1;animation:swBlink 1s steps(2) infinite;}
.sw-replay-side{justify-self:end;}
.sw-replay-side .sw-btn{min-height:0;padding:0 12px;}
.sw-stage.replay .sw-effects,.sw-stage.replay .sw-feed{display:none;}
.sw-emote{display:inline-flex;align-items:center;gap:5px;}
.sw-countdown{background:rgba(26,30,46,.3);pointer-events:none;text-align:center;align-content:center;gap:6px;}
.sw-round-label,.sw-map-label{color:#fff;background:var(--ink);padding:0 14px;}
.sw-round-label{font-size:clamp(22px,3vw,34px);}
.sw-map-label{font-size:clamp(18px,2.2vw,26px);color:var(--acc);}
.sw-count{font-family:'Press Start 2P',monospace;font-size:clamp(56px,11vw,128px);line-height:1.3;color:#fff;text-shadow:8px 8px 0 var(--ink);animation:swPop .4s steps(4);}
/* các thông báo giữa mép trên xếp chồng, không đè nhau */
.sw-top{position:absolute;top:10px;left:50%;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:6px;pointer-events:none;text-align:center;}
.sw-banner{background:rgba(26,30,46,.88);color:#fff;padding:4px 14px;pointer-events:none;}
.sw-zone{display:flex;align-items:center;gap:8px;background:rgba(26,30,46,.88);border:3px solid var(--ink);color:#fff;padding:0 10px;white-space:nowrap;}
.sw-zone b{font-weight:400;font-size:26px;line-height:1.1;min-width:4ch;}
.sw-zone.warn{border-color:#b06bff;}
.sw-zone.shrink,.sw-zone.closed{background:#4b2080;border-color:#e9c8ff;}
.sw-banner.sw-banner-zone{background:#4b2080;border:3px solid #e9c8ff;font-size:clamp(20px,2.2vw,26px);animation:swIn .25s steps(4);}
.sw-banner.sw-banner-warn{white-space:nowrap;padding:0 12px;background:#8e2a15;border:3px solid #fc683b;}
.sw-card{padding:24px 28px;text-align:center;min-width:min(420px,90%);max-width:92%;max-height:100%;overflow:auto;animation:swIn .25s steps(4);}
.sw-card-title{font-size:clamp(26px,3.4vw,38px);font-weight:400;line-height:1.1;margin:8px 0;color:var(--acc);}
.sw-card-sub{color:var(--dim);margin:0;}
.sw-card-actions{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin-top:8px;}

/* Chỉ số & bản đồ */
.sw-settings{margin-top:20px;padding:18px;}
.sw-settings-head{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px;margin-bottom:12px;}
.sw-settings-head h2{font-size:28px;font-weight:400;line-height:1;margin:0;color:var(--acc);}
.sw-settings-note{color:var(--dim);flex:1;}
.sw-settings-sub{font-size:22px;font-weight:400;color:#fff;margin:14px 0 8px;}
.sw-maps{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;}
.sw-map{display:flex;flex-direction:column;align-items:stretch;gap:4px;text-align:left;padding:8px;border:4px solid var(--ink);border-radius:0;
  background:var(--well);color:var(--text);font:inherit;cursor:pointer;}
.sw-map:hover:not(.ro):not(.on){border-color:#97a1bf;}
.sw-map.on{border-color:var(--acc);background:var(--panel2);}
.sw-map.ro{cursor:default;}
.sw-map:disabled{opacity:.5;}
.sw-map-art{position:relative;display:grid;place-items:center;aspect-ratio:16/9;overflow:hidden;}
.sw-map-art canvas{position:absolute;inset:0;width:100%;height:100%;}
.sw-map-q{position:relative;font-family:'Press Start 2P',monospace;font-size:32px;color:#fff;text-shadow:4px 4px 0 var(--ink),-2px 0 0 var(--ink),0 -2px 0 var(--ink);}
.sw-map-name{font-size:22px;line-height:1.1;}
.sw-map-desc{font-size:18px;color:var(--dim);line-height:1.15;}
.sw-settings-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:10px;}
.sw-field{padding:8px 10px;background:#30374f;border:3px solid transparent;}
.sw-field.mod{border-color:var(--acc);}
.sw-field-label{display:flex;justify-content:space-between;gap:8px;font-size:19px;color:var(--dim);}
.sw-field-val{color:#fff;white-space:nowrap;}
.sw-field-row{display:flex;align-items:center;gap:8px;}
.sw-field-row input[type=range]{-webkit-appearance:none;appearance:none;flex:1;min-width:0;height:32px;background:transparent;cursor:pointer;}
.sw-field-row input[type=range]::-webkit-slider-runnable-track{height:10px;background:var(--ink);}
.sw-field-row input[type=range]::-moz-range-track{height:10px;background:var(--ink);}
.sw-field-row input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:16px;height:26px;margin-top:-8px;background:var(--acc);border:3px solid var(--ink);border-radius:0;}
.sw-field-row input[type=range]::-moz-range-thumb{width:10px;height:20px;background:var(--acc);border:3px solid var(--ink);border-radius:0;}
.sw-field-row input:disabled{cursor:default;opacity:.65;}
.sw-field-num{width:80px;min-height:40px;padding:2px 6px;font-size:20px;}

.sw-drops{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:10px;}
.sw-drops .sw-btn{display:inline-flex;align-items:center;gap:4px;padding:4px 6px;}
.sw-help{display:flex;flex-wrap:wrap;gap:8px 18px;align-items:center;margin-top:12px;font-size:19px;color:var(--dim);}
.sw-legend{display:flex;flex-wrap:wrap;gap:6px 14px;}
.sw-legend i{font-style:normal;display:inline-flex;align-items:center;gap:6px;}
@keyframes swIn{from{opacity:0;transform:translateY(8px);}to{opacity:1;transform:none;}}
@keyframes swBlink{50%{opacity:.5;}}
@keyframes swPop{from{transform:scale(1.6);}to{transform:scale(1);}}
@keyframes swGain{0%,25%{opacity:0;transform:translate(4px,8px);}40%,72%{opacity:1;transform:translate(2px,0);}100%{opacity:0;transform:translate(-14px,12px) scale(.5);}}
@keyframes swFill{0%{background:var(--well);}35%{background:#fff;transform:scale(1.6);}100%{background:var(--pc);transform:none;}}
@keyframes swDrain{0%{background:var(--pc);}40%{background:#fff;transform:scale(1.4);}100%{background:var(--well);transform:none;}}
@keyframes swThrob{50%{opacity:.45;}}
@keyframes swGone{to{opacity:0;}}
@keyframes swOpen{to{transform:scale(0);}}
@keyframes swSpin{from{transform:rotate(360deg);}to{transform:none;}}
@keyframes swFly{from{translate:0 0;}to{translate:0 -8px;}}
@media (prefers-reduced-motion:reduce){.sw-restart-tiles{display:none;}.sw-lowhp,.sw-restart-title,.sw-restart-title svg,.sw-replay-tag,.sw-gain,.sw-num-up,.sw-pips span.new,.sw-count,.sw-card,.sw-feed-row,.sw-banner-zone,.sw-hero-fly{animation:none;}.sw-hp-fill{transition:none;}}
@media (max-width:640px){.sw-root{padding:16px 8px 32px;}.sw-hero{height:170px;}}
`;

/** Đầu trang: bản đồ thật làm nền, bốn máy bay của bốn ghế bay phía trên */
function Hero({ children }) {
  return (
    <div className="sw-hero">
      <MapArt ids={["hills"]} className="sw-hero-map" />
      <PixelSprite sheet="ship" i={1} scale={2} className="sw-hero-fly" style={{ left: "6%", top: "18%", rotate: "70deg" }} />
      <PixelSprite sheet="ship" i={2} scale={2} className="sw-hero-fly" style={{ left: "14%", bottom: "8%", rotate: "40deg", animationDelay: "-1.6s" }} />
      <PixelSprite sheet="ship" i={3} scale={2} className="sw-hero-fly" style={{ right: "14%", top: "8%", rotate: "-130deg", animationDelay: "-.8s" }} />
      <PixelSprite sheet="ship" i={0} scale={2} className="sw-hero-fly" style={{ right: "6%", bottom: "16%", rotate: "-70deg", animationDelay: "-2s" }} />
      <h1 className="sw-title">SKY WAR</h1>
      <MusicButton className="sw-hero-music" />
      {children}
    </div>
  );
}

function ControlsHelp() {
  return (
    <div className="sw-rules">
      <div><b>Bay</b><br /><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> hoặc <kbd>↑</kbd><kbd>←</kbd><kbd>↓</kbd><kbd>→</kbd></div>
      <div><b>Ngắm 360°</b><br />Rê chuột, mũi máy bay luôn quay theo con trỏ</div>
      <div><b>Bắn</b><br />Chuột trái (giữ để bắn liên tục) hoặc <kbd>Space</kbd><br />Nhặt tên lửa thì có {DEFAULT_CFG.missileTime} giây để phóng bằng chuột phải hoặc <kbd>E</kbd>. Đang bay mà gặp kẻ khác gần hơn, tên lửa tự đổi mục tiêu. Đuổi {DEFAULT_CFG.missileLife} giây không trúng thì nó biến mất. Tên lửa biết lượn vòng qua núi, cua gấp khi nó tới gần để né.</div>
      <div><b>Biểu cảm</b><br />{EMOTES.map(e => <span key={e.key} className="sw-emote" style={{ marginRight: 12 }}><kbd>{e.key}</kbd><BitIcon rows={e.rows} colors={EMOTE_COLORS} size={2} />{e.name}</span>)}<br />Đang tàng hình thì không hiện được.</div>
      <div><b>Đạn có hạn</b><br />Mặc định {DEFAULT_CFG.ammoStart} viên mỗi ván, bắn {DEFAULT_CFG.fireRate} viên/giây. Hết đạn thì nhặt hộp băng đạn.</div>
      <div><b>Luật</b><br />Mỗi ván 1 mạng. Núi cản máy bay và đạn nhưng đâm vào không mất máu. Hai máy bay đâm nhau thì nổ, mỗi bên mất {DEFAULT_CFG.collideDmg} máu (bên có khiên chỉ mất khiên). Thắng {DEFAULT_CFG.wins} ván là vô địch. Chủ phòng chỉnh được mọi chỉ số.</div>
      <div><b>Chia phe</b><br />Hai phe, mỗi phe một màu, tối đa {TEAM_MAX} người. Hạ hết phe kia là thắng ván. Đạn bay xuyên qua đồng đội, đâm đồng đội chỉ bị đẩy ra. Hai phe lệch người vẫn chơi được.</div>
      <div><b>Bo thu dần</b><br />Đánh được {DEFAULT_CFG.zoneAfter / 60} phút thì vùng an toàn co về một điểm ngẫu nhiên trong {DEFAULT_CFG.zoneTime} giây. Ở ngoài bo mất {DEFAULT_CFG.zoneDmg} máu mỗi giây, khiên không đỡ được.</div>
      <div><b>Vật phẩm</b><ul>{Object.entries(ITEM_TYPES).map(([k, t]) => <li key={k}><ItemIcon type={k} />{t.label}</li>)}</ul></div>
    </div>
  );
}

export default function SkyWarApp() {
  const { displayName, avatar, isGoogle } = useAuth();
  const [name, setName] = useState("");
  const [inputRoom, setInputRoom] = useState(readInviteRoom);
  const [roomId, setRoomId] = useState("");
  const [myRole, setMyRole] = useState("");
  const [meta, setMeta] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [practice, setPractice] = useState(false);
  useRoomUrlSync(roomId);
  useGameStyles("skywar-styles", STYLES);

  const fieldName = isGoogle ? displayName : (name || displayName);
  const statusRef = useRef(null);
  useEffect(() => { statusRef.current = meta?.status ?? null; }, [meta?.status]);

  /* ── Nhạc nền: ở sảnh và phòng chờ; trong trận thì SkyWarGame chọn theo bản đồ ── */
  const inGame = practice || (meta?.status === "playing" && !!meta.sky);
  useEffect(() => { if (!inGame) playMusic({ track: "title" }); }, [inGame]);
  useEffect(() => () => playMusic(null), []);

  /* ── Nghe phòng ── */
  useEffect(() => {
    if (!roomId) return;
    return listenSkyMeta(roomId, setMeta);
  }, [roomId]);

  /* ── Có mặt / mất mạng ── */
  useEffect(() => {
    if (!roomId || !myRole) return;
    return onValue(ref(db, ".info/connected"), snap => {
      if (!snap.val()) return;
      update(ref(db, `rooms/${roomId}/players/${myRole}`), { online: true }).catch(() => {});
      onDisconnect(ref(db, `rooms/${roomId}/players/${myRole}/online`)).set(false);
    });
  }, [roomId, myRole]);

  /* ── Rời game (đóng game / về Hub) → nhả ghế ── */
  useEffect(() => {
    if (!roomId || !myRole) return;
    return () => { leaveSkyRoom(roomId, myRole, statusRef.current); };
  }, [roomId, myRole]);

  const enterRoom = (id, role) => { setMeta(null); setRoomId(id); setMyRole(role); setError(""); };

  const handleCreate = async () => {
    const n = fieldName.trim();
    if (!n) { setError("Nhập tên của bạn trước đã."); return; }
    setBusy(true); setError("");
    try { enterRoom(await createSkyRoom(n, { avatar, ship: loadShipLocal(), cfg: loadSavedCfg() }), "player1"); }
    catch (e) { setError(e?.message || "Không tạo được phòng — thử lại."); }
    finally { setBusy(false); }
  };

  const handleJoin = async () => {
    const n = fieldName.trim();
    const code = inputRoom.trim().toUpperCase();
    if (!n) { setError("Nhập tên của bạn trước đã."); return; }
    if (code.length !== 6) { setError("Mã phòng gồm 6 ký tự."); return; }
    setBusy(true); setError("");
    try { enterRoom(code, await joinSkyRoom(code, n, { avatar, ship: loadShipLocal() })); }
    catch (e) { setError(e?.message || "Không vào được phòng — thử lại."); }
    finally { setBusy(false); }
  };

  const handleLeave = () => {
    // cleanup của effect phía trên sẽ gọi leaveSkyRoom
    setRoomId(""); setMyRole(""); setMeta(null);
  };

  const handleCopy = () => {
    copyInviteLink(roomId);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  /* ════════ Phòng tập (offline, không cần phòng) ════════ */
  if (practice) {
    const me = { name: fieldName.trim() || "Bạn", avatar, online: true, ship: loadShipLocal() };
    return (
      <div className="sw-root">
        <SkyWarGame practice myRole="player1" meta={{ players: { player1: me } }} onLeave={() => setPractice(false)} />
      </div>
    );
  }

  /* ════════ Sảnh ════════ */
  if (!roomId) {
    return (
      <div className="sw-root">
        <div className="sw-wrap">
          <Hero>
            <p className="sw-sub">Không chiến 2–{MAX_PLAYERS} người · mỗi ván 1 mạng · chủ phòng tuỳ chỉnh luật</p>
          </Hero>
          <div className="sw-cards">
            <section className="sw-card-box" aria-labelledby="sw-create-h">
              <h2 id="sw-create-h">Tạo phòng</h2>
              <label className="sw-label" htmlFor="sw-name">Tên phi công</label>
              <input id="sw-name" className="sw-input" value={fieldName} maxLength={NAME_MAX} autoComplete="nickname"
                disabled={isGoogle} onChange={e => setName(e.target.value)}
                onKeyDown={e => { if (isSubmitEnter(e)) handleCreate(); }} />
              <button className="sw-btn sw-btn-primary sw-btn-block" onClick={handleCreate} disabled={busy}>
                {busy ? "Đang tạo…" : "Tạo phòng mới"}
              </button>
            </section>
            <section className="sw-card-box" aria-labelledby="sw-join-h">
              <h2 id="sw-join-h">Vào phòng</h2>
              <label className="sw-label" htmlFor="sw-code">Mã phòng (6 ký tự)</label>
              <input id="sw-code" className="sw-input code" value={inputRoom} maxLength={6} autoComplete="off"
                autoCapitalize="characters" spellCheck={false} placeholder="ABC123"
                onChange={e => setInputRoom(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6))}
                onKeyDown={e => { if (isSubmitEnter(e)) handleJoin(); }} />
              <button className="sw-btn sw-btn-block" onClick={handleJoin} disabled={busy}>
                {busy ? "Đang vào…" : "Vào phòng"}
              </button>
            </section>
            <section className="sw-card-box" aria-labelledby="sw-practice-h">
              <h2 id="sw-practice-h">Phòng tập</h2>
              <p className="sw-label" style={{ marginBottom: 14 }}>
                Chơi một mình, bắn tự do vào các mục tiêu bay để làm quen điều khiển và vật phẩm. Không cần mã phòng.
              </p>
              <button className="sw-btn sw-btn-block" onClick={() => { setError(""); setPractice(true); }}>
                Vào phòng tập
              </button>
            </section>
          </div>
          {error && <div className="sw-error" role="alert">{error}</div>}
          {NO_KEYBOARD && <div className="sw-note">Sky War cần bàn phím. Hãy chơi trên máy tính.</div>}
          <ControlsHelp />
        </div>
      </div>
    );
  }

  if (!meta) {
    return <div className="sw-root"><p className="sw-sub" role="status">Đang kết nối phòng…</p></div>;
  }

  const players = meta.players || {};

  /* Ghế của mình bị dọn (vd. bị đánh dấu offline rồi chủ phòng về phòng chờ) */
  if (!players[myRole]) {
    return (
      <div className="sw-root">
        <div className="sw-wrap" style={{ textAlign: "center" }}>
          <p className="sw-error" role="alert">Bạn không còn trong phòng {roomId} (mất kết nối quá lâu).</p>
          <button className="sw-btn" style={{ marginTop: 16 }} onClick={handleLeave}>Về sảnh</button>
        </div>
      </div>
    );
  }

  /* ════════ Trong trận ════════ */
  if (meta.status === "playing" && meta.sky) {
    return (
      <div className="sw-root">
        <SkyWarGame roomId={roomId} myRole={myRole} meta={meta} onLeave={handleLeave} />
      </div>
    );
  }

  /* ════════ Phòng chờ ════════ */
  const online = onlineRoles(players);
  const host = online[0];
  const isHost = host === myRole;
  const problem = startProblem(players, meta.cfg);
  const isTeam = meta.cfg.mode === "team";
  const ships = assignShips(players, meta.cfg);
  const changeCfg = (key, value) => {
    setCfgField(roomId, key, value);
    saveCfgLocal({ ...meta.cfg, [key]: value });
  };
  const slotCard = (r, emptyLabel) => {
    const p = players[r];
    if (!p) {
      return (
        <li key={r} className="sw-slot empty"><div className="sw-slot-name">{emptyLabel}</div></li>
      );
    }
    return (
      <li key={r} className={`sw-slot${r === myRole ? " me" : ""}`} style={{ "--pc": lookOfShip(ships[r]).body }}>
        <span className="sw-slot-ship"><PixelSprite sheet="ship" i={ships[r]} scale={2} /></span>
        <div className="sw-slot-text">
          <div className="sw-slot-name" title={p.name}>{r === myRole && <YouIcon />}<span>{p.name}</span></div>
          {p.online === false ? <div className="sw-slot-meta off">Mất kết nối</div> : <div className="sw-slot-meta">{kindOf(ships[r]).name}</div>}
          <span className="sw-sr">{shipName(ships[r])}{r === myRole ? ", là bạn" : ""}{r === host ? ", chủ phòng" : ""}</span>
        </div>
        {r === host && <span className="sw-slot-host" title="Chủ phòng"><CrownIcon /></span>}
      </li>
    );
  };

  return (
    <div className="sw-root">
      <div className="sw-wrap">
        <Hero />
        <div className="sw-roomhead">
          <button className="sw-code" onClick={handleCopy} aria-label={`Mã phòng ${roomId.split("").join(" ")}. Bấm để sao chép link mời`}>
            <strong>{roomId}</strong>
            <span aria-live="polite">{copied ? "Đã sao chép link!" : "Sao chép link mời"}</span>
          </button>
          <span className="sw-wait">{online.length}/{MAX_PLAYERS} phi công</span>
        </div>

        <div className="sw-modes">
          <div role="radiogroup" aria-label="Chế độ chơi">
            {[["solo", "Đấu đơn"], ["team", "Chia phe"]].map(([id, label]) => (
              <button key={id} type="button" role="radio" className="sw-btn" aria-checked={meta.cfg.mode === id}
                tabIndex={meta.cfg.mode === id ? 0 : -1} disabled={!isHost}
                onClick={() => changeCfg("mode", id)}
                onKeyDown={e => {
                  if (!e.key.startsWith("Arrow")) return;
                  e.preventDefault();
                  changeCfg("mode", id === "solo" ? "team" : "solo");
                  (e.currentTarget.nextElementSibling ?? e.currentTarget.previousElementSibling)?.focus();
                }}>
                {label}
              </button>
            ))}
          </div>
          {isTeam && isHost && <button className="sw-btn" disabled={online.length < 2} onClick={() => randomTeams(roomId)}>Chia ngẫu nhiên</button>}
          <span className="sw-wait">{isTeam ? "Mỗi phe chọn một màu, đồng đội mỗi người một kiểu máy bay." : "Mỗi người một màu, xuất phát ở góc ngẫu nhiên. Sống sót cuối cùng là thắng."}</span>
        </div>

        {isTeam ? (
          <div className="sw-teamcols">
            {TEAM_IDS.map(id => {
              const members = SLOTS.filter(r => players[r] && teamOf(players, r) === id);
              const info = teamInfo(meta.cfg, id);
              const rival = teamInfo(meta.cfg, TEAM_IDS.find(x => x !== id));
              const mineTeam = teamOf(players, myRole) === id;
              const canColor = mineTeam || (isHost && !members.length);
              const pickColor = c => setTeamColor(roomId, id, c);
              return (
                <section key={id} className="sw-teamcol" style={{ "--tc": info.body }} aria-labelledby={`sw-team-${id}`}>
                  <div className="sw-teamcol-head">
                    <h2 id={`sw-team-${id}`}>{info.name}<small>{members.length} người</small></h2>
                    {!mineTeam && (
                      <button className="sw-btn sw-btn-sm" disabled={members.length >= TEAM_MAX} onClick={() => setTeam(roomId, myRole, id, meta.cfg)}>
                        {members.length >= TEAM_MAX ? "Phe đã đủ" : "Sang phe này"}
                      </button>
                    )}
                  </div>
                  <div className="sw-colors" role="radiogroup" aria-label={`Màu của ${info.name}`}>
                    {COLOR_IDS.map(c => {
                      const on = info.color === c, taken = rival.color === c, label = colorOf(c).label;
                      return (
                        <button key={c} type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1}
                          disabled={taken || (!canColor && !on)} style={{ "--pc": colorOf(c).body }}
                          className={`sw-color${on ? " on" : ""}${taken ? " taken" : ""}`}
                          aria-label={taken ? `${label}, phe kia đang dùng` : label} title={taken ? `${label}: phe kia đang dùng` : label}
                          onClick={() => { if (canColor && !on) pickColor(c); }}
                          onKeyDown={e => {
                            if (!canColor || !e.key.startsWith("Arrow")) return;
                            e.preventDefault();
                            const free = COLOR_IDS.filter(x => x !== rival.color);
                            const dir = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : -1;
                            const next = free[(free.indexOf(c) + dir + free.length) % free.length];
                            pickColor(next);
                            e.currentTarget.parentElement.children[COLOR_IDS.indexOf(next)]?.focus();
                          }} />
                      );
                    })}
                  </div>
                  <ul className="sw-slots">
                    {members.length ? members.map(r => slotCard(r)) : slotCard("none", "Chưa có ai")}
                  </ul>
                </section>
              );
            })}
          </div>
        ) : (
          <ul className="sw-slots" aria-label="Các ghế trong phòng">
            {SLOTS.map((r, i) => slotCard(r, `Ghế ${i + 1} trống`))}
          </ul>
        )}

        <div className="sw-roomactions">
          {isHost ? (
            <button className="sw-btn sw-btn-primary" disabled={!!problem || busy}
              onClick={async () => { setBusy(true); try { await startMatch(roomId, players, meta.cfg); } finally { setBusy(false); } }}>
              Cất cánh!
            </button>
          ) : null}
          <span className="sw-wait" role="status">
            {problem ?? (isHost ? "Sẵn sàng, bấm Cất cánh để bắt đầu." : `Chờ ${players[host]?.name ?? "chủ phòng"} bắt đầu…`)}
          </span>
          <button className="sw-btn sw-btn-ghost" style={{ marginLeft: "auto" }} onClick={handleLeave}>Rời phòng</button>
        </div>
        <PlanePicker players={players} role={myRole} cfg={meta.cfg} onPick={ship => { saveShipLocal(ship); pickShip(roomId, myRole, ship, meta.cfg); }} />
        <SkyWarSettings cfg={meta.cfg}
          onChange={isHost ? changeCfg : null}
          onReset={() => { const c = resetCfg(meta.cfg); setCfgAll(roomId, c); saveCfgLocal(c); }}
          note={isHost ? "Bạn là chủ phòng: chỉnh tự do trước khi cất cánh." : `Chỉ ${players[host]?.name ?? "chủ phòng"} được chỉnh.`} />
        {NO_KEYBOARD && <div className="sw-note">Sky War cần bàn phím. Hãy chơi trên máy tính.</div>}
        <ControlsHelp />
      </div>
    </div>
  );
}
