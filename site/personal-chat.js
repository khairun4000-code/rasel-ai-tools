(() => {
  const dialog = document.querySelector('#personal-chat-dialog');
  const composer = document.querySelector('#personal-chat-composer');
  const input = document.querySelector('#personal-chat-input');
  const messages = document.querySelector('#personal-chat-messages');
  const status = document.querySelector('#personal-chat-status');
  const send = document.querySelector('#personal-chat-send');
  const reset = document.querySelector('#personal-chat-reset');
  const connect = document.querySelector('#personal-chat-connect');
  const dashboardPrompts = [...document.querySelectorAll('.desktop-prompt, .live-prompt')];
  const pagesPaths = ['/rasel-ai-tools/', '/rasel-ai-tools/index.html'];
  const onPages = location.origin === 'https://khairun4000-code.github.io' && pagesPaths.includes(location.pathname);
  const endpoint = onPages ? 'http://127.0.0.1:8890/api/chat' : '/api/chat';
  const draftKey = 'rasel-ai.connection-draft';
  const replies = {
    quota: ['Gemini’s usage limit has been reached. Try again later.', 'Gemini-এর ব্যবহারের সীমা শেষ হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।'],
    key: ['Gemini could not use the API key. Check the key and project.', 'Gemini API key ব্যবহার করতে পারেনি। কী ও Google প্রজেক্টটি দেখুন।'],
    blocked: ['Gemini could not return an answer for this question.', 'Gemini এই প্রশ্নের উত্তর দিতে পারেনি।'],
    invalid: ['This question or conversation is too long. Try a shorter question or start a new conversation.', 'প্রশ্ন বা কথোপকথনটি বেশি দীর্ঘ। ছোট প্রশ্ন করুন অথবা নতুন কথোপকথন শুরু করুন।'],
    unavailable: ['Could not reach Gemini. Try again in a moment.', 'Gemini-এর সঙ্গে সংযোগ হয়নি। একটু পরে আবার চেষ্টা করুন।'],
    connect: ['Connect Gemini on this computer to send your question.', 'প্রশ্ন পাঠাতে এই কম্পিউটারে Gemini সংযোগ দিন।'],
    localAccess: ['Keep Rasel AI running on this computer. Open this page in Chrome and allow local network access if asked.', 'এই কম্পিউটারে Rasel AI চালু রাখুন। পেজটি Chrome-এ খুলুন এবং চাইলে লোকাল নেটওয়ার্ক অ্যাক্সেস Allow করুন।'],
  };
  const conversation = [];
  let session = '';
  let busy = false;
  let opener = null;

  if (onPages && location.hash.startsWith('#rasel-session=')) {
    const candidate = new URLSearchParams(location.hash.slice(1)).get('rasel-session');
    if (/^[A-Za-z0-9_-]{43}$/.test(candidate || '')) session = candidate;
    history.replaceState(history.state, '', location.pathname + location.search);
  }

  function localized(english, bengali) {
    return document.documentElement.lang === 'bn' ? bengali : english;
  }

  function openChat(source) {
    if (dialog.open) return;
    opener = source;
    input.placeholder = localized('Type a question…', 'আপনার প্রশ্ন লিখুন…');
    const dashboard = document.querySelector('#dashboard-dialog');
    if (dashboard.open) dashboard.close();
    dialog.showModal();
    if (onPages && !session) showConnect('connect');
    input.focus();
  }

  function showConnect(problem) {
    connect.hidden = false;
    status.textContent = localized(...replies[problem]);
  }

  function addMessage(role, content) {
    const message = document.createElement('div');
    message.className = `personal-chat-message ${role}`;
    const name = document.createElement('strong');
    name.textContent = role === 'user' ? localized('You', 'আপনি') : 'Rasel AI';
    const body = document.createElement('p');
    body.tabIndex = 0;
    body.dir = 'auto';
    body.textContent = content;
    message.append(name, body);
    messages.append(message);
    messages.scrollTop = messages.scrollHeight;
    return message;
  }

  function requestMessages(question) {
    const context = [question];
    let length = question.content.length;
    for (let index = conversation.length - 2; index >= 0; index -= 2) {
      const pair = conversation.slice(index, index + 2);
      length += pair[0].content.length + pair[1].content.length;
      if (length > 12_000) break;
      context.unshift(...pair);
    }
    return context;
  }

  async function ask(content) {
    if (!content || busy) return;
    if (onPages && !session) {
      input.value = content;
      showConnect('connect');
      return;
    }
    busy = true;
    send.disabled = true;
    reset.disabled = true;
    input.readOnly = true;
    input.value = '';
    status.textContent = localized('Waiting for Gemini…', 'Gemini-এর উত্তরের অপেক্ষায়…');
    const pending = addMessage('user', content);

    try {
      const question = { role: 'user', content };
      const response = await fetch(endpoint, {
        method: 'POST',
        mode: 'cors',
        credentials: 'omit',
        ...(onPages ? { targetAddressSpace: 'loopback' } : {}),
        headers: {
          'Content-Type': 'application/json',
          ...(onPages ? { 'X-Rasel-Session': session } : {}),
        },
        body: JSON.stringify({ messages: requestMessages(question) }),
        signal: AbortSignal.timeout(60_000),
      });
      const result = await response.json();
      if (!response.ok || typeof result.reply !== 'string' || !result.reply.trim()) {
        const problem = Object.hasOwn(replies, result.error) ? result.error : 'unavailable';
        throw new Error(problem);
      }
      conversation.push(question, { role: 'assistant', content: result.reply.slice(0, 4000) });
      if (conversation.length > 6) conversation.splice(0, 2);
      addMessage('assistant', result.reply);
      connect.hidden = true;
      status.textContent = '';
    } catch (error) {
      pending.remove();
      input.value = content;
      if (error.message === 'connect') {
        session = '';
        showConnect('connect');
      } else if (onPages && error instanceof TypeError) {
        showConnect('localAccess');
      } else {
        status.textContent = localized(...(Object.hasOwn(replies, error.message) ? replies[error.message] : replies.unavailable));
      }
    } finally {
      busy = false;
      send.disabled = false;
      reset.disabled = false;
      input.readOnly = false;
      if (dialog.open) input.focus();
    }
  }

  document.addEventListener('click', event => {
    const link = event.target.closest('a[data-tool="chat"]');
    if (!link) return;
    event.preventDefault();
    openChat(link);
  });

  for (const prompt of dashboardPrompts) {
    prompt.addEventListener('submit', event => {
      event.preventDefault();
      const question = prompt.elements.q;
      openChat(event.submitter || question);
      if (busy || !question.value.trim()) return;
      ask(question.value.trim());
      for (const form of dashboardPrompts) form.elements.q.value = '';
    });
  }

  composer.addEventListener('submit', event => {
    event.preventDefault();
    ask(input.value.trim());
  });

  input.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    composer.requestSubmit();
  });

  reset.addEventListener('click', () => {
    conversation.length = 0;
    messages.replaceChildren();
    status.textContent = '';
    input.value = '';
    input.focus();
  });

  dialog.addEventListener('close', () => { opener?.focus(); });

  connect.addEventListener('click', () => {
    try { sessionStorage.setItem(draftKey, input.value); }
    catch { /* The connection still works if browser storage is disabled. */ }
  });

  if (session) {
    let draft = '';
    try {
      draft = sessionStorage.getItem(draftKey) || '';
      sessionStorage.removeItem(draftKey);
    } catch { /* The connection still works if browser storage is disabled. */ }
    openChat(document.querySelector('a[data-tool="chat"]'));
    input.value = draft.slice(0, input.maxLength);
    status.textContent = localized('Gemini is connected. Send your question here.', 'Gemini সংযোগ হয়েছে। এখানে প্রশ্ন পাঠান।');
  }
})();
