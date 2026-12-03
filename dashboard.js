'use strict';

const desktopPositions = {
  chat: { card: [307, 505, 302, 84], row: 354 },
  image: { card: [624, 505, 312, 84], row: 396 },
  video: { card: [951, 505, 319, 84], row: 439 },
  voice: { card: [307, 599, 302, 84], row: 482 },
  writing: { card: [624, 599, 312, 84], row: 523 },
  coding: { card: [951, 599, 319, 84], row: 565 },
  documents: { card: [307, 691, 331, 84], row: 604 },
  translate: { card: [654, 691, 335, 84], row: 645 },
};

const tools = new Map([...document.querySelectorAll('.live-card')].map(link => [link.dataset.tool, link]));
const dialog = document.querySelector('#dashboard-dialog');
const dialogTitle = document.querySelector('#dialog-title');
const dialogContent = document.querySelector('#dialog-content');
const menuButton = document.querySelector('.live-menu');
const desktopQuery = document.querySelector('#desktop-question');
const liveQuery = document.querySelector('#live-question');
const languageKey = 'rasel-ai.language';
const recentKey = 'rasel-ai.recent-tools';

function getPreference(key) {
  try { return window.localStorage.getItem(key); }
  catch { return null; }
}

function savePreference(key, value) {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // Browsers can block local storage while still allowing the dashboard to run.
  }
}

function setMenu(open) {
  menuButton.setAttribute('aria-expanded', String(open));
  document.querySelector('.live-sidebar').classList.toggle('is-open', open);
}

function textFor(en, bn) {
  return document.documentElement.lang === 'bn' ? bn : en;
}

function setLanguage(language) {
  document.documentElement.lang = language;
  document.querySelectorAll('[data-en]').forEach(node => { node.textContent = textFor(node.dataset.en, node.dataset.bn); });
  document.querySelectorAll('[data-label-en]').forEach(node => { node.setAttribute('aria-label', textFor(node.dataset.labelEn, node.dataset.labelBn)); });
  liveQuery.placeholder = textFor(liveQuery.dataset.placeholderEn, liveQuery.dataset.placeholderBn);
  const mission = document.querySelector('.live-mission');
  mission.alt = textFor(mission.dataset.altEn, mission.dataset.altBn);
  savePreference(languageKey, language);
  setMenu(false);
}

function cloneToolLink(original, className) {
  const link = original.cloneNode(false);
  link.className = className;
  return link;
}

function desktopLink(original, bounds) {
  const link = cloneToolLink(original, 'desktop-control');
  const coordinates = ['--x', '--y', '--w', '--h'];
  bounds.forEach((value, index) => { link.style.setProperty(coordinates[index], value); });
  const name = original.querySelector('strong').cloneNode(true);
  name.className = 'sr-only';
  link.append(name);
  return link;
}

for (const [key, source] of tools) {
  const { card, row } = desktopPositions[key];
  document.querySelector('#desktop-cards').append(desktopLink(source, card));
  document.querySelector('#desktop-navigation').append(desktopLink(source, [15, row, 248, 40]));
  const liveNavLink = cloneToolLink(source, 'live-nav');
  const icon = source.querySelector('img').cloneNode();
  const label = source.querySelector('strong').cloneNode(true);
  liveNavLink.append(icon, label);
  document.querySelector('#live-tool-nav').append(liveNavLink);
}

function addParagraph(en, bn) {
  const paragraph = document.createElement('p');
  paragraph.textContent = textFor(en, bn);
  dialogContent.append(paragraph);
}

function addLanguageOptions() {
  const options = document.createElement('div');
  options.className = 'dialog-options';
  for (const [code, label] of [['en', 'English'], ['bn', 'বাংলা']]) {
    const option = document.createElement('button');
    option.className = 'dialog-option';
    option.type = 'button';
    option.lang = code;
    option.dataset.language = code;
    option.textContent = label;
    option.setAttribute('aria-pressed', String(document.documentElement.lang === code));
    options.append(option);
  }
  dialogContent.append(options);
}

function addToolList(keys) {
  const list = document.createElement('ul');
  list.className = 'dialog-list';
  for (const key of keys) {
    const item = document.createElement('li');
    const source = tools.get(key);
    const link = cloneToolLink(source, 'dialog-link');
    const name = document.createElement('span');
    name.textContent = source.querySelector('strong').textContent;
    const provider = document.createElement('span');
    provider.textContent = source.dataset.provider;
    link.append(name, provider);
    item.append(link);
    list.append(item);
  }
  dialogContent.append(list);
}

function recentTools() {
  return (getPreference(recentKey) || '').split(',').filter(key => tools.has(key));
}

function rememberTool(key) {
  const history = recentTools().filter(previous => previous !== key);
  savePreference(recentKey, [key, ...history].slice(0, 5).join(','));
}

const views = {
  tools() {
    dialogTitle.textContent = textFor('Explore AI Tools', 'এআই টুলস দেখুন');
    addParagraph('AI Chat gives you ChatGPT and Gemini links. The other tools open in new tabs and may require free accounts or have usage limits.', 'এআই চ্যাট থেকে ChatGPT ও Gemini খুলতে পারবেন। অন্য টুলগুলো নতুন ট্যাবে খুলবে এবং কিছু সেবায় ফ্রি অ্যাকাউন্ট বা ব্যবহারের সীমা থাকতে পারে।');
    addToolList(tools.keys());
  },
  language() {
    dialogTitle.textContent = textFor('Language', 'ভাষা');
    addLanguageOptions();
  },
  notifications() {
    dialogTitle.textContent = textFor('Notifications', 'নোটিফিকেশন');
    addParagraph('All eight AI tool links are ready to use.', 'আটটি এআই টুলের লিংক ব্যবহার করা যাবে।');
    addParagraph('The prompt box lets you copy a question and continue in ChatGPT or Gemini.', 'প্রশ্ন লিখে কপি করে ChatGPT বা Gemini-তে চালিয়ে যেতে পারবেন।');
    addParagraph('English and Bangla are available in Settings.', 'সেটিংস থেকে বাংলা বা ইংরেজি বেছে নিতে পারবেন।');
  },
  upgrade() {
    dialogTitle.textContent = textFor('Tool plans', 'টুলের প্ল্যান');
    addParagraph('Rasel AI opens services with free access or a free tier. Optional paid upgrades are handled by each service.', 'Rasel AI থেকে ফ্রি অ্যাক্সেস বা ফ্রি প্ল্যান আছে এমন সেবাগুলো খুলতে পারবেন। ঐচ্ছিক পেইড প্ল্যান সংশ্লিষ্ট সাইটে পাওয়া যাবে।');
  },
  dashboard() {
    dialogTitle.textContent = textFor('My Dashboard', 'আমার ড্যাশবোর্ড');
    const history = recentTools();
    if (history.length) {
      addParagraph('Recently opened on this device', 'এই ডিভাইসে সম্প্রতি খোলা টুল');
      addToolList(history);
    } else addParagraph('Your recently opened tools will appear here.', 'সম্প্রতি খোলা টুলগুলো এখানে দেখা যাবে।');
  },
  settings() {
    dialogTitle.textContent = textFor('Settings', 'সেটিংস');
    addParagraph('Choose the dashboard language.', 'ড্যাশবোর্ডের ভাষা বেছে নিন।');
    addLanguageOptions();
  },
  help() {
    dialogTitle.textContent = textFor('Help & Support', 'সহায়তা');
    addParagraph('Select an AI tool to open the provider’s site. For account, credit, or generation questions, use that provider’s help page.', 'যেকোনো এআই টুল বেছে নিলে সেই সেবার সাইট খুলবে। অ্যাকাউন্ট, ক্রেডিট বা কিছু তৈরি করার বিষয়ে প্রশ্ন থাকলে সংশ্লিষ্ট সাইটের সহায়তা পাতা দেখুন।');
    addParagraph('The prompt box copies your question so you can paste it into ChatGPT or Gemini.', 'প্রশ্নের বক্স থেকে প্রশ্ন কপি করে ChatGPT বা Gemini-তে পেস্ট করুন।');
  },
  logout() {
    dialogTitle.textContent = textFor('Logout', 'লগআউট');
    addParagraph('The Rasel AI dashboard uses no account. You can clear the recent tools saved on this device.', 'Rasel AI ড্যাশবোর্ডে অ্যাকাউন্ট লাগে না। এই ডিভাইসে রাখা সাম্প্রতিক টুলের তালিকা মুছে দিতে পারেন।');
    const clear = document.createElement('button');
    clear.className = 'dialog-option';
    clear.type = 'button';
    clear.dataset.clearHistory = '';
    clear.textContent = textFor('Clear recent tools', 'সাম্প্রতিক টুল মুছুন');
    dialogContent.append(clear);
  },
};

document.addEventListener('click', event => {
  const action = event.target.closest('[data-action]');
  if (action) {
    dialogContent.replaceChildren();
    views[action.dataset.action]();
    dialog.showModal();
  }

  const language = event.target.closest('[data-language]');
  if (language) {
    dialog.close();
    setLanguage(language.dataset.language);
    document.querySelector(`${language.dataset.language === 'bn' || innerWidth <= 1023 ? '.responsive' : '#desktop'} [data-action="language"]`).focus();
  }

  if (event.target.closest('[data-clear-history]')) {
    savePreference(recentKey, null);
    dialogContent.replaceChildren();
    addParagraph('The recent tools list has been cleared.', 'সাম্প্রতিক টুলের তালিকা মুছে দেওয়া হয়েছে।');
    dialog.querySelector('.dialog-close').focus();
  }

  const tool = event.target.closest('a[data-tool]');
  if (tool) rememberTool(tool.dataset.tool);
});

menuButton.addEventListener('click', () => setMenu(menuButton.getAttribute('aria-expanded') !== 'true'));
document.querySelector('#live-navigation').addEventListener('click', event => {
  if (event.target.closest('a')) setMenu(false);
});

for (const [field, counterpart] of [[desktopQuery, liveQuery], [liveQuery, desktopQuery]]) {
  field.addEventListener('input', () => { counterpart.value = field.value; });
  field.form.addEventListener('submit', () => rememberTool('chat'));
}

setLanguage(getPreference(languageKey) === 'bn' ? 'bn' : 'en');
