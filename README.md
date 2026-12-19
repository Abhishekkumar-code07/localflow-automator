# LocalFlow Automator

A Chrome extension that runs AI tasks on the current page using your own local model or your own API key:
summarize a page, pull out key data, ask questions about it, or work through practice quizzes.

**[▶ Watch the 1-minute demo](demo/localflow-demo.mp4)** (sample data; replies shown are from a stand-in AI)

## Disclaimer

**This project is for study help and for automating your own tasks only.**

- Do not use it to cheat: not in exams, graded tests, assessments, certifications or interviews, and not anywhere
  the rules of your school, employer or the website forbid AI help or automation.
- **You alone are responsible for how you use it.** If you are caught cheating or using unfair means, the
  consequences are yours. The author accepts no responsibility for penalties, failed courses, suspended accounts
  or any other loss.
- AI answers can be wrong. Check them yourself.
- The software is provided as is, with no warranty.

## Setup

You need Chrome 116 or newer and [Node.js](https://nodejs.org) 22.18 or newer.

1. Download the code: on this GitHub page press **Code → Download ZIP** and unzip it (or use `git clone`).
2. Open a terminal in that folder and run:

   ```
   npm install
   npm run build
   ```

3. In Chrome, open `chrome://extensions` and turn on **Developer mode** (top right).
4. Press **Load unpacked** and select the `dist` folder.
5. Pin **LocalFlow Automator** from the puzzle-piece menu, open it and choose a provider under **Settings**.

To update later, download the new code, run `npm run build` again and press the reload icon (↻) on the extension.

## Set up a provider (popup → Settings)

| Provider | What you need |
| --- | --- |
| Ollama (default) | [Ollama](https://ollama.com) running, and a model: `ollama pull llama3.2` |
| Gemini Nano | Nothing to install: Chrome's built-in model. No key or limit. Press **Download model** once. Needs Chrome 138+, 22 GB free disk, and over 4 GB video memory or 16 GB RAM with 4 cores |
| Gemini | Your own key from [Google AI Studio](https://aistudio.google.com/apikey) |
| Groq | Your own key from [Groq](https://console.groq.com/keys) |

**Test connection and list models** shows what your setup can use. Gemini and Groq are the tested options;
Ollama and Gemini Nano have not yet been tried with a real model. Free API plans have daily limits.

### If Ollama refuses the connection

Allow the extension's origin, then quit Ollama from the system tray and start it again. On Windows (PowerShell):

```
setx OLLAMA_ORIGINS "chrome-extension://*"
```

This allows every installed Chrome extension to call your Ollama. To allow only this one, use
`chrome-extension://<id>`, with the ID shown on `chrome://extensions`.

## Shortcut

**Alt+C** opens LocalFlow. To use other keys, press **Change shortcut** under Settings (or open
`chrome://extensions/shortcuts`). Chrome requires Ctrl or Alt in the combination. If another extension already
uses Alt+C, set yours there.

**Alt+S** starts a snip and **Alt+M** opens LocalFlow listening. Both can be changed in the same place.

## Snip and solve

For diagrams, pictures and anything else that isn't ordinary text. Press **✂ Snip and solve** (or **Alt+S**), drag a box
around the question, and the answer appears in a card on the page and in the chat. Esc or right-click cancels.
**Snip answers** picks the style: answer and reason, answer only, step by step, or code only. Words typed in the box
when you press the button go along as extra instructions.

It needs a model that can read pictures: Gemini, Groq (snips always use `qwen/qwen3.8-27b`, which Groq lists as a
preview model), or a vision model in Ollama such as `llama3.2-vision`. Gemini Nano is not supported for snips.
**A picture cannot be masked**, so anything visible inside your box is sent as it is. Snip has been tried with real Gemini; with Groq and Ollama only with a
stand-in model so far.

## Code questions

Ask in the box, for example "write the C++ code for this problem". LocalFlow reads the problem and the starter code in
the editor. When a reply contains code, **Insert into editor** (or say "insert the code") replaces the editor's content
with it. Nothing is run or submitted, and Ctrl+Z in the editor undoes it. Ace, Monaco and CodeMirror editors are
supported; elsewhere use **Copy last reply**. Read the code and test it: AI code can be wrong.

## Switching at a limit

Turn on **switch automatically** under Settings. When Gemini or Groq reaches a limit, the same request goes to
another Groq model (each has its own limit) or to your other provider, if you added its key. Page content is masked
the same way, but it may then reach both companies; the audit log shows when that happened. Ollama and Gemini Nano
are never switched.

## One box for tasks and questions

Type in the box on the **Tasks** tab. A short order such as "complete all" or "solve the quiz" runs the quiz in the
selected mode. Anything else is a question, answered using the current page, the last result and the conversation.
The buttons above the box run Summarize, Key data and Solve questions. **Clear chat** removes the saved conversation.

## Speak a task

Press the round microphone beside Send, or **Alt+M**, and say what you want. It is sent when you stop talking. The same
orders also work typed.

| Say | It does |
| --- | --- |
| "complete all", "solve these questions" | Runs the quiz in the selected mode |
| "answer all one by one", "automatically solve everything", "fill all the answers" | Switches to Automatic and runs it |
| "stop", "cancel the automation" | Stops the run |
| "snip and solve", "summarize this page", "show the key data" | Presses that button |
| "automatic mode", "manual mode" | Changes the mode |
| Anything else | Asked as a question |

Only plain orders are carried out: a question, or a sentence with "don't", "not" or "without", never starts anything.
Orders are understood in English. If the box already holds typed text, your words are added to it and nothing is sent until you press
Send. The first time, a tab opens so you can allow the microphone.

This uses Chrome's speech recognition, which **sends the sound to Google** to turn it into text, whichever AI provider
you chose. Nothing is masked in the sound. It needs an internet connection, and some browsers, such as Brave, don't
provide it. Automatic mode still asks you to tick the confirmation box first.

## Multiple-choice quizzes

Choose how to answer, then type "complete all" or press **Solve questions** (**Complete quiz** in Automatic):

| Mode | What happens |
| --- | --- |
| Manual (default) | Answers appear in the popup; the page is not touched |
| Automatic | Answers are found, checked a second time and clicked; Next pages are followed and Submit is pressed |

Automatic mode handles single choice, multiple choice (checkboxes) and typed answers (text, number and long-answer
boxes), and dropdown lists, including multi-select ones. It leaves name, email and already-filled fields alone.
Drag-and-drop, matching by dragging and custom-built dropdowns that aren't real `<select>` lists are not supported.

Once an Automatic run starts, the popup closes and you can use other tabs; keep the quiz tab open. The toolbar icon
shows ● while running, ✓ when finished and ! if it stopped. **Hide** shrinks the box on the quiz page to a dot. Drag the box or dot to move it.

Untick **Check answers a second time** to use one request per question page instead of two, for example on a free
plan. Answers are then not double-checked.

If a site's Next button has an unusual label, choose **Automatic**, press **Point at this site's Next button** and click
that button once (nothing is pressed). It is used on that site only when no usual Next button is found.

If you start on a question that was already submitted, it presses **Next** and carries on.

There is no countdown. **Stop**, in the
popup or in the box on the page, ends the run at any point before Submit is pressed; it can't undo a submission.

The first time you use Automatic you tick a box to accept that answers can be wrong and a submission can't be undone.
The run stops without submitting if a question or field is left empty, or if it can't find exactly one button labelled
Submit or Finish. Each page costs two model requests. Pages must stay on the same website. Quizzes inside frames or
drawn as images are not supported, and a site's own "Are you sure?" box is left for you. Do not use this on graded tests; see the
[Disclaimer](#disclaimer).

## Privacy

- **Snip and solve sends a screenshot of the box you drag, with nothing masked.** The rest of this list is about text.
- Requests to Gemini and Groq are masked on your machine first: emails, phone numbers, card numbers,
  API keys, tokens, `password=` style values and private keys.
- **Pattern matching is not anonymization.** Names, street addresses, ID numbers and unusual secret or
  phone formats can get through. Use Ollama for pages you can't risk.
- Ollama requests are not masked unless you turn that on, or the model name ends in `cloud`
  (those run on remote servers).
- Password, hidden and card or one-time-code fields are not read. Other form values are read only if you tick the box.
- The URL is sent without its query string or fragment.
- API keys are kept in `chrome.storage.local`, unencrypted, in your Chrome profile.
- The audit log keeps the last 50 requests, with partial previews only.
- Your unsent message and the conversation are kept in `chrome.storage.local`, exactly as typed.

## How it works

```
popup → service worker → reads the active tab → redacts (cloud) → offscreen document → provider
```

The offscreen document makes the request because Chrome can stop a service worker when a response takes
more than 30 seconds, which local models often do.

## Develop

| Command | Does |
| --- | --- |
| `npm run watch` | Rebuild on TypeScript changes (reload the extension in Chrome afterwards) |
| `npm test` | Unit tests (Node 22.18 or newer) |
| `npm run check` | Type check, test and build |

## License

[MIT](LICENSE). See also the [Disclaimer](#disclaimer).
