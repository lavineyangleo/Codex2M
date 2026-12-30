const button = document.getElementById('copy');
button.addEventListener('click', async () => {
  const text = document.getElementById('hash').textContent.trim();
  const status = document.getElementById('copy-status');
  try {
    await navigator.clipboard.writeText(text);
    status.textContent = '已复制';
  } catch {
    const range = document.createRange();
    range.selectNodeContents(document.getElementById('hash'));
    const selection = window.getSelection();
    selection.removeAllRanges(); selection.addRange(range);
    status.textContent = '已选中，请手动复制';
  }
});
