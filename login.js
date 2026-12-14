const get = id => document.getElementById(id);
const form = get('club-account');
const statusLine = get('account-status');
const identity = get('identity');
function configure() {
  const register = get('action').value === 'register';
  const method = get('method').value;
  get('name-row').hidden = !register;
  get('club-name').required = register;
  get('password').autocomplete = register ? 'new-password' : 'current-password';
  get('password').minLength = register ? 12 : 1;
  get('password').placeholder = register ? 'От 12 символов' : '';
  get('submit-account').textContent = register ? 'Создать профиль' : 'Войти';
  get('id-label').textContent = {phone:'Российский номер телефона',inn:'ИНН организации или ИП',email:'Электронная почта'}[method];
  identity.type = {phone:'tel',inn:'text',email:'email'}[method];
  identity.inputMode = {phone:'tel',inn:'numeric',email:'email'}[method];
  identity.placeholder = {phone:'+7 999 123-45-67',inn:'10 или 12 цифр',email:'club@yandex.ru'}[method];
}
get('method').onchange = () => { identity.value = ''; configure(); };
get('action').onchange = configure;
configure();
async function request(path, data) {
  const r = await fetch('api/' + path, data ? {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(data)
  } : {cache:'no-store'});
  if (!r.headers.get('content-type')?.includes('application/json')) throw Error('Сервис входа пока недоступен.');
  const result = await r.json();
  if (!r.ok) throw Error(result.error || 'Попробуйте ещё раз.');
  return result;
}
function show(profile) {
  form.hidden = Boolean(profile);
  get('profile').hidden = !profile;
  get('profile-name').textContent = profile?.name || '';
  statusLine.textContent = '';
}
form.onsubmit = async event => {
  event.preventDefault();
  const button = get('submit-account');
  button.disabled = true;
  try {
    show(await request(get('action').value,{method:get('method').value,identity:identity.value,password:get('password').value,name:get('club-name').value}));
    get('password').value = '';
  } catch(e) {statusLine.textContent = e.message;} finally {button.disabled=false;}
};
get('logout').onclick = async () => {
  try {await request('logout',{}); show(null);} catch(e) {statusLine.textContent=e.message;}
};
const initialProfile = request('me').then(show).catch(() => {
  get('submit-account').disabled = true;
  statusLine.textContent = 'Регистрация и вход станут доступны после подключения сервера.';
});
async function loadProviders() {
  const providers = await request('providers');
  if (providers.vk) addProvider('Войти через VK ID', 'api/vk');
  if (providers.max_url) {
    addProvider('Войти через MAX', providers.max_url);
    const launch = new URLSearchParams(location.hash.slice(1)).get('WebAppData');
    if (launch) {
      history.replaceState(null, '', location.pathname);
      show(await request('max', {initData:launch}));
    }
  }
}
function addProvider(title, url) {
  const link = document.createElement('a');
  link.href = url;
  link.className = 'button button-outline';
  link.textContent = title;
  form.append(link);
  const key = title.includes('VK') ? 'vk' : 'max';
  get('method').querySelector('option[value="'+key+'"]').remove();
}
initialProfile.then(loadProviders).catch(() => {});
