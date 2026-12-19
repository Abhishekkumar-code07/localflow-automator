// Speaking a task instead of typing it, with Chrome's built-in speech recognition.
// Chrome turns the sound into text on Google's servers; the extension only receives the words.

interface Result {
  isFinal: boolean;
  0: { transcript: string };
}

interface Recognition {
  lang: string;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<Result> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

const PROBLEMS: Record<string, string> = {
  'no-speech': "Didn't hear anything. Press the microphone and try again.",
  'audio-capture': 'No microphone was found.',
  network: "Chrome's speech service couldn't be reached. Some browsers, such as Brave, don't provide it.",
  'language-not-supported': "Speech recognition doesn't support your browser's language.",
};

interface Options {
  button: HTMLButtonElement;
  input: HTMLTextAreaElement;
  setStatus: (text: string) => void;
  /** Called when listening ends. `send` is false if the box already held typed text. */
  onSpoken: (send: boolean) => void;
}

/** Returns what the shortcut should do: start listening, or stop. */
export function setUpVoice({ button, input, setStatus, onSpoken }: Options): () => void {
  const scope = globalThis as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  const Speech = scope.SpeechRecognition ?? scope.webkitSpeechRecognition;
  if (!Speech) return () => setStatus("This browser doesn't provide voice input."); // The button stays hidden.
  button.hidden = false;
  let listening: Recognition | undefined;

  const askForMicrophone = () => void chrome.tabs.create({ url: chrome.runtime.getURL('mic.html') });

  button.addEventListener('click', async () => {
    if (listening) return listening.stop();
    // A popup can't show Chrome's permission question, so it is asked once on a page of its own.
    const permission = await navigator.permissions.query({ name: 'microphone' as PermissionName });
    if (permission.state !== 'granted') return askForMicrophone();

    const before = input.value.trim();
    let heard = '';
    const recognition = new Speech();
    recognition.lang = navigator.language;
    recognition.interimResults = true;
    recognition.onresult = ({ results }) => {
      heard = Array.from(results, (result) => result[0].transcript).join('').trim();
      input.value = [before, heard].filter(Boolean).join(' ');
    };
    recognition.onerror = ({ error }) => {
      heard = '';
      if (error === 'not-allowed') return askForMicrophone();
      if (error !== 'aborted') setStatus(PROBLEMS[error] ?? `Voice input failed (${error}).`);
    };
    recognition.onend = () => {
      listening = undefined;
      button.classList.remove('listening');
      button.title = 'Speak a task';
      button.setAttribute('aria-pressed', 'false');
      if (!heard) return;
      setStatus('');
      onSpoken(!before);
    };
    listening = recognition;
    button.classList.add('listening');
    button.title = 'Stop listening';
    button.setAttribute('aria-pressed', 'true');
    setStatus('Listening… say a task or a question.');
    recognition.start();
  });
  return () => button.click();
}
