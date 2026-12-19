const result = document.querySelector('#result')!;

try {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  for (const track of stream.getTracks()) track.stop(); // Only the permission was needed.
  result.textContent = 'Done. Close this tab, open LocalFlow and press the microphone button.';
} catch (error) {
  result.textContent =
    (error as Error).name === 'NotFoundError'
      ? 'No microphone was found.'
      : 'The microphone is blocked. Click the icon at the left of the address bar, allow the microphone and reload this page.';
}

export {};
