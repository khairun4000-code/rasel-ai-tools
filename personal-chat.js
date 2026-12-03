(() => {
  const dialog = document.querySelector('#personal-chat-dialog');
  const composer = document.querySelector('#personal-chat-composer');
  const input = document.querySelector('#personal-chat-input');
  const status = document.querySelector('#personal-chat-status');
  const dashboardQuestions = [...document.querySelectorAll('.desktop-prompt, .live-prompt')];
  let opener = null;

  function localized(english, bengali) {
    return document.documentElement.lang === 'bn' ? bengali : english;
  }

  function openChat(source, question = '') {
    opener = source;
    input.value = question.slice(0, input.maxLength);
    status.textContent = '';
    const dashboard = document.querySelector('#dashboard-dialog');
    if (dashboard.open) dashboard.close();
    if (!dialog.open) dialog.showModal();
    input.focus();
  }

  document.addEventListener('click', event => {
    const link = event.target.closest('a[data-tool="chat"]');
    if (!link) return;
    event.preventDefault();
    openChat(link);
  });

  for (const form of dashboardQuestions) {
    form.addEventListener('submit', event => {
      event.preventDefault();
      const field = form.elements.q;
      openChat(event.submitter || field, field.value.trim());
      field.value = '';
    });
  }

  composer.addEventListener('submit', async event => {
    event.preventDefault();
    const question = input.value.trim();
    if (!question) {
      status.textContent = localized('Type a question first.', 'আগে একটি প্রশ্ন লিখুন।');
      input.focus();
      return;
    }
    try {
      await navigator.clipboard.writeText(question);
      status.textContent = localized('Question copied. Open ChatGPT or Gemini and paste it there.', 'প্রশ্ন কপি হয়েছে। ChatGPT বা Gemini খুলে সেখানে পেস্ট করুন।');
    } catch {
      status.textContent = localized('Copy the question, then open ChatGPT or Gemini below.', 'প্রশ্নটি কপি করে নিচের ChatGPT বা Gemini খুলুন।');
      input.focus();
      input.select();
    }
  });

  dialog.addEventListener('close', () => { opener?.focus(); });
})();
