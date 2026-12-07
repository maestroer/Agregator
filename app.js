const menuButton = document.querySelector('.menu-toggle');
const nav = document.querySelector('.main-nav');
menuButton?.addEventListener('click', () => {
  const open = nav.classList.toggle('open');
  menuButton.setAttribute('aria-expanded', String(open));
});
nav?.querySelectorAll('a').forEach(a => a.addEventListener('click', () => {
  nav.classList.remove('open');
  menuButton?.setAttribute('aria-expanded', 'false');
}));

// Demo-only content. Replace with verified organizer submissions before publication.
const daysEl = document.getElementById('calendarDays');
if (daysEl) {
const demoEvents = {
  '2026-12-08': [{type:'training',name:'Групповое занятие — пример',time:'18:00',club:'Демо-школа №1',description:'Демонстрационная запись. Время и место не подтверждены.'}],
  '2026-12-11': [{type:'tournament',name:'Пятничный турнир — пример',time:'19:00',club:'Демо-клуб SPG',description:'Демонстрационная запись. Дата, формат и условия не подтверждены.'}],
  '2026-12-15': [{type:'training',name:'Разбор игровых ситуаций — пример',time:'19:30',club:'Демо-школа №2',description:'Макет занятия, не реальный анонс.'}],
  '2026-12-18': [{type:'training',name:'Открытый урок — пример',time:'18:30',club:'Демо-школа SPG',description:'Макет обучающего мероприятия, не реальный анонс.'}],
  '2026-12-25': [{type:'special',name:'Зимний покерный вечер — пример',time:'20:00',club:'Демо-клуб SPG',description:'Демонстрационное событие для показа календаря.'}]
};
const monthNames = ['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь'];
const dayNames = ['вс','пн','вт','ср','чт','пт','сб'];
let shownYear = 2026;
let shownMonth = 11;
let selectedDate = '2026-12-11';
const monthLabel = document.getElementById('monthLabel');
const selectedDateEl = document.getElementById('selectedDate');
const eventList = document.getElementById('eventList');
const pad = n => String(n).padStart(2,'0');
const keyFor = (y,m,d) => `${y}-${pad(m+1)}-${pad(d)}`;
const eventClass = type => type === 'training' ? 'training' : type === 'special' ? 'special' : '';
const eventLabel = type => type === 'training' ? 'ОБУЧЕНИЕ' : type === 'special' ? 'СПЕЦСОБЫТИЕ' : 'ТУРНИР';

function renderEvents(key) {
  selectedDate = key;
  const [y,m,d] = key.split('-').map(Number);
  const date = new Date(y,m-1,d);
  selectedDateEl.textContent = `${d} ${monthNames[m-1].toLowerCase()}`;
  const events = demoEvents[key] || [];
  if (!events.length) {
    eventList.innerHTML = `<div class="empty-events"><span>✳</span><h3>Пока тихо</h3><p>На эту дату демонстрационных событий нет. Загляни на другие дни календаря.</p></div>`;
    return;
  }
  eventList.innerHTML = events.map(e => `<article class="event-item ${eventClass(e.type)}"><div class="event-type">${eventLabel(e.type)} · ДЕМО</div><h4>${e.name}</h4><div class="event-time">${e.time} · ${e.club}</div><p>${e.description}</p></article>`).join('');
}
function renderCalendar() {
  monthLabel.textContent = `${monthNames[shownMonth]} ${shownYear}`;
  daysEl.innerHTML = '';
  const firstDay = new Date(shownYear,shownMonth,1).getDay();
  const offset = (firstDay + 6) % 7;
  const count = new Date(shownYear,shownMonth+1,0).getDate();
  const prevCount = new Date(shownYear,shownMonth,0).getDate();
  for(let i=0;i<42;i++){
    let day, year=shownYear, month=shownMonth, muted=false;
    if(i<offset){day=prevCount-offset+i+1;month--;muted=true;if(month<0){month=11;year--;}}
    else if(i>=offset+count){day=i-offset-count+1;month++;muted=true;if(month>11){month=0;year++;}}
    else day=i-offset+1;
    const key=keyFor(year,month,day);
    const events=demoEvents[key]||[];
    const btn=document.createElement('button');
    btn.className='day'+(muted?' muted':'')+(key===selectedDate?' selected':'');
    btn.type='button';
    btn.setAttribute('aria-label',`${day} ${monthNames[month]} ${year}${events.length?' — есть события':''}`);
    btn.innerHTML=`${day}${events.length?`<span class="dots">${events.map(e=>`<i class="${e.type==='training'?'gold':e.type==='special'?'gray':''}"></i>`).join('')}</span>`:''}`;
    btn.addEventListener('click',()=>{renderEvents(key);renderCalendar();});
    daysEl.appendChild(btn);
  }
}
document.getElementById('prevMonth')?.addEventListener('click',()=>{shownMonth--;if(shownMonth<0){shownMonth=11;shownYear--;}renderCalendar();});
document.getElementById('nextMonth')?.addEventListener('click',()=>{shownMonth++;if(shownMonth>11){shownMonth=0;shownYear++;}renderCalendar();});
renderCalendar();renderEvents(selectedDate);
}

// Client-side demo filters for the sample club cards.
const filterButtons=[...document.querySelectorAll('.filter')];
const clubCards=[...document.querySelectorAll('.club-card')];
const searchInput=document.getElementById('clubSearch');
let activeFilter='all';
function filterClubs(){
  const q=(searchInput?.value||'').trim().toLowerCase();
  clubCards.forEach(card=>{
    const matchesFilter=activeFilter==='all'||card.dataset.tags.split(' ').includes(activeFilter);
    const matchesSearch=(card.dataset.name||'').toLowerCase().includes(q);
    card.hidden=!(matchesFilter&&matchesSearch);
  });
}
filterButtons.forEach(btn=>btn.addEventListener('click',()=>{
  filterButtons.forEach(b=>b.classList.remove('active'));
  btn.classList.add('active');activeFilter=btn.dataset.filter;filterClubs();
}));
searchInput?.addEventListener('input',filterClubs);
