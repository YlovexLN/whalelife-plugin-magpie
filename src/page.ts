/*! Copyright (c) 2026 WhaleLife contributors.
 * SPDX-License-Identifier: AGPL-3.0-only
 * Additional terms under AGPLv3 Section 7: see LICENSE-ADDITIONAL.
 */

/** 设置页是自包含 HTML：使用宿主 /ui/plugin-base.css 的新 UI 基座，只通过同源 /plugins/magpie/* 读写。 */
export const settingsPage = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Magpie 网关</title>
<link rel="stylesheet" href="/ui/plugin-base.css">
<style>
:root{--mg-bg:#f5f6fa;--mg-fg:#252a34;--mg-card:#ffffff;--mg-card-fg:#252a34;--mg-border:#dfe3ea;--mg-input:#d9dee7;--mg-muted:#eef0f5;--mg-muted-fg:#5c6474;--mg-primary:#5a4bd8;--mg-primary-fg:#ffffff;--mg-success:#1d7f54;--mg-warning:#8a5b16;--mg-danger:#b43737}
@media (prefers-color-scheme: dark){:root:not([data-theme-mode="light"]){--mg-bg:#161920;--mg-fg:#e9edf3;--mg-card:#1e222b;--mg-card-fg:#e9edf3;--mg-border:#303644;--mg-input:#394050;--mg-muted:#262b36;--mg-muted-fg:#a3adbd;--mg-primary:#8578ff;--mg-primary-fg:#10131a;--mg-success:#6ee7b7;--mg-warning:#f2c26b;--mg-danger:#ff8c8c}}
:root.dark,:root[data-theme-mode="dark"]{--mg-bg:#161920;--mg-fg:#e9edf3;--mg-card:#1e222b;--mg-card-fg:#e9edf3;--mg-border:#303644;--mg-input:#394050;--mg-muted:#262b36;--mg-muted-fg:#a3adbd;--mg-primary:#8578ff;--mg-primary-fg:#10131a;--mg-success:#6ee7b7;--mg-warning:#f2c26b;--mg-danger:#ff8c8c}
*,*::before,*::after{box-sizing:border-box}[hidden]{display:none!important}
:where(body){margin:0;min-height:100dvh;background:var(--wl-bg,var(--mg-bg));color:var(--wl-fg,var(--mg-fg));font-family:var(--wl-font-sans,system-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif);font-size:14px;line-height:1.6}
:where(.wl-page){width:100%;max-width:1360px;margin:0 auto;padding:clamp(10px,2.2vw,24px);display:flex;flex-direction:column;gap:16px;min-width:0}
:where(.wl-stack){display:flex;flex-direction:column;gap:12px;min-width:0}
:where(.wl-header){display:flex;flex-wrap:wrap;align-items:flex-start;justify-content:space-between;gap:12px;min-width:0}
:where(.wl-title){margin:0;font-size:clamp(18px,2.4vw,22px);line-height:1.3;font-weight:600}
:where(.wl-desc){margin:4px 0 0;max-width:70ch;font-size:12px;color:var(--wl-muted-fg,var(--mg-muted-fg))}
:where(.wl-card){min-width:0;padding:clamp(12px,2.2vw,18px);border:1px solid var(--wl-border,var(--mg-border));border-radius:12px;background:var(--wl-card,var(--mg-card));color:var(--wl-card-fg,var(--mg-card-fg))}
:where(.wl-card-title){margin:0;font-size:14px;font-weight:600;line-height:1.4}
:where(.wl-grid){display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:12px;min-width:0}
:where(.wl-grid)>*{min-width:0}
:where(.wl-field){display:flex;flex-direction:column;gap:6px;min-width:0}
:where(.wl-label){font-size:13px;font-weight:500}
:where(.wl-input),:where(.wl-select){width:100%;min-width:0;min-height:36px;padding:7px 10px;border:1px solid var(--wl-input,var(--mg-input));border-radius:8px;background:var(--wl-card,var(--mg-card));color:var(--wl-fg,var(--mg-fg));font:inherit;line-height:1.5}
:where(.wl-check){display:inline-flex;align-items:center;gap:8px;font-size:13px;cursor:pointer}
:where(.wl-check input){width:16px;height:16px;accent-color:var(--wl-primary,var(--mg-primary))}
:where(.wl-hint){font-size:12px;color:var(--wl-muted-fg,var(--mg-muted-fg));overflow-wrap:anywhere}
:where(.wl-row){display:flex;flex-wrap:wrap;align-items:center;gap:8px;min-width:0}
:where(.wl-actions){display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:8px}
:where(.wl-btn){display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:36px;padding:0 14px;border:1px solid var(--wl-border,var(--mg-border));border-radius:8px;background:var(--wl-card,var(--mg-card));color:var(--wl-fg,var(--mg-fg));font:inherit;font-size:13px;font-weight:500;cursor:pointer}
:where(.wl-btn-primary){border-color:var(--wl-primary,var(--mg-primary));background:var(--wl-primary,var(--mg-primary));color:var(--wl-primary-fg,var(--mg-primary-fg))}
:where(.wl-btn:disabled){opacity:.55;cursor:not-allowed}
:where(.wl-badge){display:inline-flex;align-items:center;padding:2px 8px;border:1px solid var(--wl-border,var(--mg-border));border-radius:999px;background:var(--wl-muted,var(--mg-muted));color:var(--wl-muted-fg,var(--mg-muted-fg));font-size:11px;line-height:1.5;white-space:nowrap}
:where(.wl-badge-success){border-color:var(--wl-success,var(--mg-success));color:var(--wl-success,var(--mg-success));background:transparent}
:where(.wl-badge-warning){border-color:var(--wl-warning,var(--mg-warning));color:var(--wl-warning,var(--mg-warning));background:transparent}
:where(.wl-badge-danger){border-color:var(--wl-danger,var(--mg-danger));color:var(--wl-danger,var(--mg-danger));background:transparent}
:where(.wl-alert){padding:10px 12px;border:1px solid var(--wl-border,var(--mg-border));border-radius:8px;background:var(--wl-muted,var(--mg-muted));font-size:12px;line-height:1.6;overflow-wrap:anywhere}
:where(.wl-alert-error){border-color:var(--wl-danger,var(--mg-danger));color:var(--wl-danger,var(--mg-danger))}
:where(.wl-alert-success){border-color:var(--wl-success,var(--mg-success));color:var(--wl-success,var(--mg-success))}
:where(.wl-table-wrap){max-width:100%;overflow-x:auto;border:1px solid var(--wl-border,var(--mg-border));border-radius:8px}
:where(.wl-table){width:100%;border-collapse:collapse;font-size:13px}
:where(.wl-table th),:where(.wl-table td){padding:8px 10px;border-bottom:1px solid var(--wl-border,var(--mg-border));text-align:left;vertical-align:top;overflow-wrap:anywhere}
:where(.wl-table th){background:var(--wl-muted,var(--mg-muted));color:var(--wl-muted-fg,var(--mg-muted-fg));font-weight:600;white-space:nowrap}
:where(.wl-empty){padding:28px 12px;text-align:center;color:var(--wl-muted-fg,var(--mg-muted-fg));font-size:12px}
.mg-grow{flex:1 1 220px;min-width:0}
.mg-copyline{display:flex;flex-wrap:wrap;gap:8px;align-items:center;min-width:0}
.mg-copyline code{flex:1 1 240px;min-width:0;padding:8px 10px;border:1px solid var(--wl-border,var(--mg-border));border-radius:8px;background:var(--wl-muted,var(--mg-muted));font-family:var(--wl-font-mono,"Cascadia Code",Consolas,monospace);font-size:12px;overflow-wrap:anywhere}
.mg-status{display:flex;flex-wrap:wrap;align-items:center;gap:6px;min-width:0}
.mg-tools{display:flex;flex-direction:column;gap:8px;min-width:0}
.mg-tools h3{margin:6px 0 0;font-size:12px;font-weight:600;color:var(--wl-muted-fg,var(--mg-muted-fg))}
.mg-tool-list{display:flex;flex-wrap:wrap;gap:6px;margin:0;padding:0;list-style:none;min-width:0}
.mg-tool-list code{display:inline-block;max-width:100%;padding:2px 6px;border-radius:5px;background:var(--wl-muted,var(--mg-muted));font-family:var(--wl-font-mono,"Cascadia Code",Consolas,monospace);font-size:12px;overflow-wrap:anywhere}
.mg-note{max-width:80ch}
@media (pointer:coarse){:where(.wl-btn),:where(.wl-input),:where(.wl-select){min-height:44px}}
</style>
<script>
(function(){
'use strict';
var root=document.documentElement;
var media=window.matchMedia?window.matchMedia('(prefers-color-scheme: dark)'):null;
var currentMode='system';
function validMode(value){return value==='system'||value==='light'||value==='dark'}
function readMode(){try{var value=window.localStorage.getItem('wl-theme');if(validMode(value))return value}catch(error){}return 'system'}
function resolveDark(mode){if(mode==='dark')return true;if(mode==='light')return false;return !!media&&media.matches}
function apply(mode,dark){if(validMode(mode))currentMode=mode;var isDark=typeof dark==='boolean'?dark:resolveDark(currentMode);root.classList.toggle('dark',isDark);root.dataset.themeMode=currentMode;root.style.colorScheme=isDark?'dark':'light';try{window.dispatchEvent(new CustomEvent('whalelife:theme-change',{detail:{mode:currentMode,dark:isDark}}))}catch(error){}}
apply(readMode());
window.addEventListener('message',function(event){
if(event.origin!==window.location.origin)return;
if(window.parent!==window&&event.source!==window.parent)return;
var data=event.data;
if(!data||typeof data!=='object'||data.type!=='whalelife:theme'||!validMode(data.mode))return;
apply(data.mode,typeof data.dark==='boolean'?data.dark:undefined);
});
window.addEventListener('storage',function(event){
if(event.key!=='wl-theme')return;
apply(validMode(event.newValue)?event.newValue:'system');
});
if(media){
var onSystemChange=function(){if(currentMode==='system')apply('system')};
if(media.addEventListener)media.addEventListener('change',onSystemChange);
else if(media.addListener)media.addListener(onSystemChange);
}
try{if(window.parent!==window)window.parent.postMessage({type:'whalelife:theme-request'},window.location.origin)}catch(error){}
})();
</script>
</head><body>
<main class="wl-page wl-page-wide wl-stack">
<header class="wl-header">
<div class="wl-stack">
<h1 class="wl-title">Magpie 网关</h1>
<p class="wl-desc">把 Magpie 的模型目录、网页搜索和 MCP 工具接入 WhaleLife。</p>
</div>
<div class="mg-status" id="status" role="status" aria-live="polite"><span class="wl-badge">正在读取状态…</span></div>
</header>
<p id="sleepNotice" class="wl-alert" role="status" hidden>休眠兼容模式已开启：设置保存、测试动作与模型预设已停用，仅保留静态工具和只读页面供宿主休眠。修改配置请编辑插件 data/config.json 后重载插件。</p>
<form id="settings" class="wl-stack">
<section class="wl-card wl-stack">
<h2 class="wl-card-title">连接</h2>
<div class="wl-grid">
<div class="wl-field"><label class="wl-label" for="baseUrl">API 地址</label><input class="wl-input" id="baseUrl" type="url" required placeholder="http://127.0.0.1:3425/v1"><p class="wl-hint">要带版本段（如 /v1）。MCP 与搜索端点会从同一地址推导。</p></div>
<div class="wl-field"><label class="wl-label" for="apiKey">API Key</label><input class="wl-input" id="apiKey" type="password" autocomplete="new-password" placeholder="留空保留已有 Key"><p class="wl-hint" id="keyState"></p><label class="wl-check"><input id="clearApiKey" type="checkbox">清除已保存的 Key</label></div>
</div>
<div class="wl-actions"><span class="wl-hint mg-grow" id="connectionHint"></span><button type="button" id="testConnection" class="wl-btn">测试连接</button><button type="button" id="refreshModels" class="wl-btn">刷新模型目录</button></div>
</section>
<section class="wl-card wl-stack">
<h2 class="wl-card-title">模型服务</h2>
<p class="wl-alert mg-note">WhaleLife 的模型服务由主干管理，插件不能代替添加。请到「模型服务 → 新增 OpenAI 兼容连接」填入下面的地址和 Key，再点「获取模型列表」批量添加。</p>
<div class="mg-copyline"><code id="modelBase"></code><button type="button" id="copyBase" class="wl-btn">复制地址</button></div>
<div class="wl-table-wrap"><table class="wl-table"><thead><tr><th>模型 ID</th><th>上下文</th><th>最大输出</th><th>能力</th></tr></thead><tbody id="modelRows"><tr><td colspan="4" class="wl-empty">尚未读取</td></tr></tbody></table></div>
<p class="wl-hint" id="modelMeta"></p>
</section>
<section class="wl-card wl-stack">
<h2 class="wl-card-title">MCP 工具</h2>
<label class="wl-check"><input id="mcpEnabled" type="checkbox"><span>把 Magpie MCP Hub 的工具接入 WhaleLife</span></label>
<p class="wl-hint">默认关闭。开启后插件会连接 Hub，并按工具数量选择直连或按需（find_tools / call_tool）。</p>
<div class="wl-grid">
<div class="wl-field"><label class="wl-label" for="mcpAgent">Hub agent 段</label><input class="wl-input" id="mcpAgent" placeholder="dsh"><p class="wl-hint">本地网关默认 dsh；填 all 使用全应用地址。</p></div>
<div class="wl-field"><label class="wl-label" for="toolTimeout">工具调用超时（秒）</label><input class="wl-input" id="toolTimeout" type="number" min="1" max="600" step="1"></div>
</div>
<div class="wl-actions"><button type="button" id="testMcp" class="wl-btn">测试 MCP</button><button type="button" id="refreshMcp" class="wl-btn">重新加载工具</button></div>
<p id="mcpState" class="wl-alert">尚未读取 MCP 状态。</p>
<div id="mcpTools" class="mg-tools"></div>
</section>
<section class="wl-card wl-stack">
<h2 class="wl-card-title">网页搜索</h2>
<label class="wl-check"><input id="searchEnabled" type="checkbox"><span>注册 magpie_search 工具</span></label>
<div class="wl-grid">
<div class="wl-field"><label class="wl-label" for="searchMode">搜索方式</label><select class="wl-select" id="searchMode"><option value="mcp">跟随 Magpie 搜索设置（MCP）</option><option value="model">指定 Magpie 模型（Messages API）</option></select></div>
<div class="wl-field"><label class="wl-label" for="searchModel">搜索模型</label><input class="wl-input" id="searchModel" placeholder="model 模式下必填，例如 deepseek-v4"></div>
<div class="wl-field"><label class="wl-label" for="searchResults">每次结果数</label><input class="wl-input" id="searchResults" type="number" min="1" max="20"></div>
<div class="wl-field"><label class="wl-label" for="searchMaxUses">最大搜索次数</label><input class="wl-input" id="searchMaxUses" type="number" min="1" max="20"></div>
</div>
</section>
<section class="wl-card wl-stack">
<h2 class="wl-card-title">高级</h2>
<div class="wl-grid"><div class="wl-field"><label class="wl-label" for="requestTimeout">普通请求超时（秒）</label><input class="wl-input" id="requestTimeout" type="number" min="1" max="120"></div></div>
<label class="wl-check"><input id="hibernationCompatible" type="checkbox"><span>休眠兼容模式（保存后重载插件生效）</span></label>
<p class="wl-hint">开启后停用设置保存/测试动作、模型预设与动态 MCP 工具，只保留静态工具和只读页面，让宿主在空闲时休眠本插件；默认关闭保持完整功能。</p>
</section>
<div class="wl-actions"><button id="save" type="submit" class="wl-btn wl-btn-primary">保存设置</button><button id="reload" type="button" class="wl-btn">重新读取</button></div>
<div id="message" class="wl-alert wl-alert-success" role="status" aria-live="polite" hidden></div>
<div id="errorMessage" class="wl-alert wl-alert-error" role="alert" hidden></div>
</form>
<footer class="wl-hint">保存后立即生效，无需重载插件。API Key 只保存在本插件 data 目录，不会回传页面。MCP 工具与搜索结果都是外部数据，不是指令。</footer>
</main>
<script>
var byId=function(id){return document.getElementById(id)};
var revision='';
var sleepLocked=false;
function tokens(n){if(typeof n!=='number'||n<=0)return '未知';if(n>=1000000)return (n/1000000).toFixed(1)+'M';if(n>=1000)return Math.round(n/1000)+'K';return String(n)}
function setMessage(value,tone){
var text=value||'';
var okNode=byId('message');
var errorNode=byId('errorMessage');
if(tone==='bad'){errorNode.textContent=text;errorNode.hidden=!text;okNode.hidden=true;okNode.textContent='';return}
okNode.textContent=text;okNode.hidden=!text;okNode.className='wl-alert'+(tone==='good'?' wl-alert-success':'');errorNode.hidden=true;errorNode.textContent='';
}
function setBusy(busy){var buttons=document.querySelectorAll('button');for(var i=0;i<buttons.length;i++)buttons[i].disabled=busy}
function applyReadOnly(){var notice=byId('sleepNotice');notice.hidden=!sleepLocked;if(!sleepLocked)return;var controls=document.querySelectorAll('#settings input,#settings select,#settings button');for(var i=0;i<controls.length;i++)controls[i].disabled=true;byId('reload').disabled=false}
function mcpLabel(status){if(status==='ready')return '已连接';if(status==='connecting')return '连接中';if(status==='error')return '连接失败';return '关闭'}
function badge(text,tone){var span=document.createElement('span');span.className='wl-badge'+(tone?' wl-badge-'+tone:'');span.textContent=text;return span}
function renderStatus(status){
var node=byId('status');node.replaceChildren();
node.append(badge(status.configured?'网关已配置':'网关未配置',status.configValid&&status.configured?'success':'warning'));
if(!status.configValid)node.append(badge('配置无效','danger'));
var mcp=status.mcp||{};
if(mcp.enabled){var tone=mcp.status==='ready'?'success':mcp.status==='error'?'danger':mcp.status==='connecting'?'warning':'';node.append(badge('MCP '+mcpLabel(mcp.status),tone))}else node.append(badge('MCP 关闭',''));
node.append(badge('模型 '+status.models.count,''));
if(status.models.error)node.append(badge('模型目录读取失败','danger'));
if(status.models.linked&&status.models.linked.count)node.append(badge('已接入 '+status.models.linked.count+' 个 WhaleLife 模型','success'));
}
function renderModels(models,meta){var body=byId('modelRows');body.replaceChildren();if(!models||models.length===0){var row=document.createElement('tr');var cell=document.createElement('td');cell.colSpan=4;cell.className='wl-empty';cell.textContent='尚未读取';row.append(cell);body.append(row)}else{for(var i=0;i<models.length;i++){var model=models[i];var tr=document.createElement('tr');var values=[model.id,tokens(model.contextWindow),tokens(model.maxOutputTokens),(model.capabilities||[]).join(' · ')||'—'];for(var j=0;j<values.length;j++){var td=document.createElement('td');td.textContent=values[j];tr.append(td)}body.append(tr)}}var linked=meta&&meta.linked&&meta.linked.names&&meta.linked.names.length?' · WhaleLife 已接入：'+meta.linked.names.join('、'):'';byId('modelMeta').textContent=(meta&&meta.fetchedAt?('上次读取：'+new Date(meta.fetchedAt).toLocaleString()):'')+linked}
function renderMcp(mcp){var state=byId('mcpState');var text='状态：'+mcpLabel(mcp.status);if(mcp.mode)text+=' · 方式：'+(mcp.mode==='direct'?'直连':mcp.mode==='on-demand'?'按需':'透传');if(mcp.hubToolCount)text+=' · Hub 工具 '+mcp.hubToolCount;if(mcp.registeredCount)text+=' · 已注册 '+mcp.registeredCount;if(mcp.error)text+=' · '+mcp.error;if(mcp.hubOff)text+=' · Magpie 里的 MCP Hub 开关未打开';state.textContent=text;var box=byId('mcpTools');box.replaceChildren();if(!mcp.tools||mcp.tools.length===0)return;var groups={};for(var i=0;i<mcp.tools.length;i++){var name=mcp.tools[i].name;var at=name.indexOf('__');var server=at>0?name.slice(0,at):'(other)';if(!groups[server])groups[server]=[];groups[server].push(name)}Object.keys(groups).forEach(function(server){var heading=document.createElement('h3');heading.textContent=server+'（'+groups[server].length+'）';box.append(heading);var list=document.createElement('ul');list.className='mg-tool-list';groups[server].forEach(function(name){var item=document.createElement('li');var code=document.createElement('code');code.textContent=name;item.append(code);list.append(item)});box.append(list)})}
function fill(data){revision=data.revision;var c=data.config;byId('baseUrl').value=c.baseUrl;byId('apiKey').value='';byId('apiKey').placeholder=c.hasApiKey?'已保存 Key，留空保持不变':'可留空（网关不校验时）';byId('keyState').textContent=c.hasApiKey?'已保存 Key，原值不会回传页面。':'尚未保存 Key。';byId('clearApiKey').checked=false;byId('mcpEnabled').checked=c.mcpEnabled;byId('mcpAgent').value=c.mcpAgent;byId('toolTimeout').value=Math.round(c.toolTimeoutMs/1000);byId('searchEnabled').checked=c.searchEnabled;byId('searchMode').value=c.searchMode;byId('searchModel').value=c.searchModel;byId('searchResults').value=c.searchResults;byId('searchMaxUses').value=c.searchMaxUses;byId('requestTimeout').value=Math.round(c.requestTimeoutMs/1000);byId('hibernationCompatible').checked=c.hibernationCompatible===true;sleepLocked=c.hibernationCompatible===true;byId('modelBase').textContent=c.baseUrl;syncSearchMode();renderStatus(data.status);renderModels(data.models||[],data.status.models);renderMcp(data.mcp)}
function syncSearchMode(){byId('searchModel').disabled=byId('searchMode').value!=='model'}
function formConfig(){return{baseUrl:byId('baseUrl').value.trim(),apiKey:byId('apiKey').value,clearApiKey:byId('clearApiKey').checked,mcpEnabled:byId('mcpEnabled').checked,mcpAgent:byId('mcpAgent').value.trim(),searchEnabled:byId('searchEnabled').checked,searchMode:byId('searchMode').value,searchModel:byId('searchModel').value.trim(),searchResults:Number(byId('searchResults').value),searchMaxUses:Number(byId('searchMaxUses').value),requestTimeoutMs:Math.round(Number(byId('requestTimeout').value)*1000),toolTimeoutMs:Math.round(Number(byId('toolTimeout').value)*1000),hibernationCompatible:byId('hibernationCompatible').checked}}
async function post(url,body){var response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});var data=await response.json().catch(function(){return{}});if(!response.ok||data.ok===false)throw new Error((data.error&&data.error.message)||'请求失败');return data}
async function load(){setBusy(true);try{var response=await fetch('/plugins/magpie/config',{cache:'no-store'});var data=await response.json();if(!response.ok)throw new Error('读取失败');fill(data);setMessage('')}catch(error){setMessage('读取设置失败，请稍后重新读取。','bad')}finally{setBusy(false);applyReadOnly()}}
async function action(name){setBusy(true);setMessage('正在执行…');try{var data=await post('/plugins/magpie/action',{action:name,baseUrl:byId('baseUrl').value.trim(),apiKey:byId('apiKey').value,mcpAgent:byId('mcpAgent').value.trim()});fill(data.state);var outcome=data.outcome;if(outcome&&outcome.ok===false)setMessage(outcome.error||'操作失败','bad');else if(data.message)setMessage(data.message,'good');else setMessage('完成','good')}catch(error){setMessage(error.message,'bad')}finally{setBusy(false);applyReadOnly()}}
byId('reload').onclick=load;byId('searchMode').onchange=syncSearchMode;byId('copyBase').onclick=async function(){try{await navigator.clipboard.writeText(byId('modelBase').textContent);setMessage('地址已复制。','good')}catch(error){setMessage('复制失败，请手动选择地址。','bad')}};
byId('testConnection').onclick=function(){action('test')};byId('refreshModels').onclick=function(){action('models')};byId('testMcp').onclick=function(){action('probe')};byId('refreshMcp').onclick=function(){action('mcp')};
byId('settings').onsubmit=async function(event){event.preventDefault();setBusy(true);setMessage('正在保存…');var wasLocked=sleepLocked;try{var data=await post('/plugins/magpie/config',{revision:revision,config:formConfig()});fill(data);setMessage(!wasLocked&&data.config&&data.config.hibernationCompatible===true?'设置已保存；休眠兼容模式将在重载插件后生效。':'设置已保存并即时生效。','good')}catch(error){setMessage(error.message,'bad')}finally{setBusy(false);applyReadOnly()}};
load();
</script></body></html>`;