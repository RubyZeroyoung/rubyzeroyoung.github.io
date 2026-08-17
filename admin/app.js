let csrfToken = '';
let previewToken = '';
let lastLogLength = 0;
const labels = {
  site: { title:'站点标题',subtitle:'副标题',description:'站点描述',author:'作者',email:'联系邮箱',url:'站点地址' },
  theme: { title:'首页标题','swiper.title':'横幅文案','swiper.image':'横幅图片','about.name':'显示名称','about.description':'个人介绍','about.email':'公开邮箱','about.github':'GitHub 地址' }
};
const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];

function toast(message, error = false) {
  const box = $('#toast'); box.textContent = message; box.className = `toast show${error ? ' error' : ''}`;
  setTimeout(() => box.classList.remove('show'), 2800);
}
function go(view) {
  $$('.view').forEach(item => item.classList.toggle('active', item.id === view));
  $$('.nav-item').forEach(item => item.classList.toggle('active', item.dataset.view === view));
}
$$('[data-view]').forEach(button => button.addEventListener('click', () => go(button.dataset.view)));
$$('[data-go]').forEach(button => button.addEventListener('click', () => go(button.dataset.go)));

async function api(url, options = {}) {
  const response = await fetch(url, { ...options, headers: { 'Content-Type':'application/json', ...(csrfToken ? {'X-CSRF-Token':csrfToken} : {}), ...(options.headers || {}) } });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || '请求失败');
  return data;
}

function renderFields(group, values) {
  const container = $(`#${group}Fields`); container.innerHTML = '';
  for (const [key, label] of Object.entries(labels[group])) {
    const field = document.createElement('label');
    const span = document.createElement('span'); span.textContent = label;
    const input = document.createElement('input'); input.name = `${group}.${key}`; input.value = values[key] || '';
    field.append(span, input); container.append(field);
  }
}
function addMenuRow(item = {label:'',url:'/'} ) {
  const row = document.createElement('div'); row.className = 'menu-row';
  const name = document.createElement('input'); name.placeholder = '菜单名称'; name.value = item.label;
  const url = document.createElement('input'); url.placeholder = '/path/ 或 https://…'; url.value = item.url;
  const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'remove-menu'; remove.textContent = '×'; remove.addEventListener('click', () => row.remove());
  row.append(name,url,remove); $('#menuList').append(row);
}
async function loadConfig() {
  const config = await api('/api/config'); renderFields('site', config.site); renderFields('theme', config.theme);
  $('#menuList').innerHTML = ''; config.menu.forEach(addMenuRow);
}
$('#addMenu').addEventListener('click', () => addMenuRow());
$('#saveConfig').addEventListener('click', async () => {
  try {
    const data = { site:{}, theme:{}, menu:[] };
    $$('#siteFields input').forEach(input => data.site[input.name.slice(5)] = input.value.trim());
    $$('#themeFields input').forEach(input => data.theme[input.name.slice(6)] = input.value.trim());
    $$('#menuList .menu-row').forEach(row => { const fields = row.querySelectorAll('input'); data.menu.push({label:fields[0].value.trim(),url:fields[1].value.trim()}); });
    await api('/api/config',{method:'PUT',body:JSON.stringify(data)}); toast('配置已保存');
  } catch(error) { toast(error.message,true); }
});

$('#markdownFile').addEventListener('change', async event => {
  const file = event.target.files[0]; if (!file) return;
  $('[name=content]').value = await file.text();
  if (!$('[name=title]').value) $('[name=title]').value = file.name.replace(/\.(md|markdown)$/i,'');
  if (!$('[name=slug]').value) $('[name=slug]').value = file.name.replace(/\.(md|markdown)$/i,'');
});
$('#assetFiles').addEventListener('change', event => {
  const files=[...event.target.files], total=files.reduce((sum,file)=>sum+file.size,0), oversized=files.find(file=>file.size>100*1024*1024);
  if(oversized || total>160*1024*1024){ event.target.value=''; toast(oversized?`${oversized.name} 超过 100 MB`:'素材总量超过 160 MB',true); $('#assetSummary').textContent='未选择素材 · 单个 ≤ 100 MB，总计 ≤ 160 MB'; return; }
  $('#assetSummary').textContent = files.length ? `已选择 ${files.length} 个素材 · ${(total/1024/1024).toFixed(1)} MB` : '未选择素材 · 单个 ≤ 100 MB，总计 ≤ 160 MB';
});
function readDataUrl(file) { return new Promise((resolve,reject) => { const reader = new FileReader(); reader.onload = () => resolve({name:file.name,data:reader.result}); reader.onerror = reject; reader.readAsDataURL(file); }); }
$('#postForm').addEventListener('submit', async event => {
  event.preventDefault(); const form = new FormData(event.target);
  try {
    const files=[...$('#assetFiles').files], total=files.reduce((sum,file)=>sum+file.size,0);
    if(files.some(file=>file.size>100*1024*1024)) throw new Error('存在超过 100 MB 的素材。');
    if(total>160*1024*1024) throw new Error('素材总量超过 160 MB。');
    const assets=[]; for(const file of files) assets.push(await readDataUrl(file));
    const payload = { title:form.get('title'),slug:form.get('slug'),content:form.get('content'),tags:form.get('tags').split(',').map(x=>x.trim()).filter(Boolean),categories:form.get('categories').split(',').map(x=>x.trim()).filter(Boolean),assets };
    const result = await api('/api/posts',{method:'POST',body:JSON.stringify(payload)}); toast(`已创建 ${result.file}`); event.target.reset(); $('#assetSummary').textContent='未选择素材 · 单个 ≤ 100 MB，总计 ≤ 160 MB';
  } catch(error) { toast(error.message,true); }
});

function renderChanges(result) {
  previewToken = result.previewToken; const list = $('#changes'); list.innerHTML = '';
  result.files.forEach(file => {
    const row = document.createElement('label'); row.className = `change-row${file.allowed?'':' blocked'}`;
    const checkbox = document.createElement('input'); checkbox.type='checkbox'; checkbox.checked=file.allowed; checkbox.disabled=!file.allowed; checkbox.value=file.file;
    const status = document.createElement('code'); status.textContent=file.status;
    const name = document.createElement('span'); name.textContent=(file.original ? `${file.original} → ${file.file}` : file.file) + (file.allowed?'':'（安全规则已排除）');
    row.append(checkbox,status,name); list.append(row);
  });
  if (!result.files.length) list.innerHTML='<div class="empty">工作区没有变更。</div>';
  $('#changeCount').textContent=`${result.files.length} 项变更`; $('#confirmPublish').disabled=!result.files.some(x=>x.allowed);
}
async function watchJob(jobId) {
  lastLogLength=0; $('#logs').textContent='';
  while (true) {
    const job = await api(`/api/jobs/${jobId}`); const all = job.logs.join('');
    if (all.length !== lastLogLength) { $('#logs').textContent=all; $('#logs').scrollTop=$('#logs').scrollHeight; lastLogLength=all.length; }
    if (job.state === 'done') return job.result;
    if (job.state === 'error') throw new Error(job.error);
    await new Promise(resolve=>setTimeout(resolve,700));
  }
}
$('#preparePublish').addEventListener('click', async () => {
  const button=$('#preparePublish'); button.disabled=true; button.textContent='正在构建…'; go('publish');
  try { const {jobId}=await api('/api/publish/prepare',{method:'POST',body:'{}'}); renderChanges(await watchJob(jobId)); toast('构建通过，请确认变更'); }
  catch(error){toast(error.message,true)} finally {button.disabled=false;button.textContent='构建并预览变更'}
});
$('#confirmPublish').addEventListener('click', async () => {
  const paths=$$('#changes input:checked').map(input=>input.value); const message=$('#commitMessage').value.trim();
  if(!message){toast('请填写提交说明',true);return}
  const button=$('#confirmPublish'); button.disabled=true; button.textContent='正在发布…';
  try { const {jobId}=await api('/api/publish',{method:'POST',body:JSON.stringify({previewToken,paths,message})}); await watchJob(jobId); toast('已推送到 GitHub，Pages 将自动更新'); previewToken=''; $('#changes').innerHTML='<div class="empty">发布完成。</div>'; }
  catch(error){toast(error.message,true);button.disabled=false} finally {button.textContent='确认并发布'}
});
$('#clearLogs').addEventListener('click',()=>{$('#logs').textContent=''});

(async()=>{try{const session=await api('/api/session');csrfToken=session.csrfToken;$('.status').classList.add('online');$('#statusText').textContent='本地服务已连接';await loadConfig()}catch(error){$('#statusText').textContent='本地服务连接失败';toast(error.message,true)}})();
