const picture = `<img width="480" height="240" style="max-width:100%;height:auto" alt="Line chart that rises over four quarters" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='480' height='240'%3E%3Crect width='480' height='240' fill='%23dbeafe'/%3E%3Cpath d='M40 200 L160 140 L280 155 L440 40' stroke='%232563eb' stroke-width='12' fill='none'/%3E%3C/svg%3E">`;

export interface ElementSpecimen {
  id: string;
  html: string;
  label?: string;
}

export interface ElementFamily {
  id: string;
  name: string;
  combination: string;
  html: string;
  specimens: ElementSpecimen[];
}

/** The Elements most pages start from, grouped by what they do. The combination opens each family. */
export const elementFamilies: ElementFamily[] = [
  {
    id: "text",
    name: "Text",
    combination: "Article opening",
    html: `<h2>Plan your week in ten minutes</h2><p>Write down what has to be finished by Friday. Everything else can wait. <a href="#">Read the full method</a>.</p><blockquote><p>If everything is on the list, nothing is.</p></blockquote><h3>Start with the calendar</h3><p>Block the hours that are already gone, then <mark>count what is left</mark>.</p>`,
    specimens: [
      { id: "h1", html: "<h1>Heading 1</h1>" },
      { id: "h2", html: "<h2>Heading 2</h2>" },
      { id: "h3", html: "<h3>Heading 3</h3>" },
      { id: "h4", html: "<h4>Heading 4</h4>" },
      { id: "h5", html: "<h5>Heading 5</h5>" },
      { id: "h6", html: "<h6>Heading 6</h6>" },
      { id: "p", html: "<p>A paragraph that runs long enough to show the line height and the space between its lines.</p>" },
      { id: "a", html: `<p><a href="#">A text link</a></p>` },
      { id: "blockquote", html: "<blockquote><p>A quote from someone else.</p></blockquote>" },
      { id: "mark", html: "<p>Some <mark>marked words</mark>.</p>" },
      { id: "code", html: "<p>Run <code>npm test</code> first.</p>" },
      { id: "kbd", html: "<p>Press <kbd>Ctrl</kbd> + <kbd>K</kbd>.</p>" },
      { id: "pre", html: "<pre><code>const ready = true;</code></pre>" },
      { id: "hr", html: "<p>Above</p><hr><p>Below</p>" },
    ],
  },
  {
    id: "lists",
    name: "Lists",
    combination: "Steps with a short summary",
    html: "<h3>Before you publish</h3><ol><li>Read the text out loud.</li><li>Check every link.<ul><li>Open each one</li><li>Fix the broken ones</li></ul></li><li>Ask one other person.</li></ol><dl><dt>Time needed</dt><dd>Fifteen minutes</dd><dt>Who</dt><dd>The writer and one reader</dd></dl>",
    specimens: [
      { id: "ul", html: "<ul><li>Coffee</li><li>Tea</li><li>Water</li></ul>" },
      { id: "ol", html: "<ol><li>First</li><li>Second</li><li>Third</li></ol>" },
      { id: "dl", html: "<dl><dt>Status</dt><dd>Ready</dd><dt>Owner</dt><dd>Design</dd></dl>" },
    ],
  },
  {
    id: "actions",
    name: "Actions",
    combination: "Question with two buttons and a link",
    html: `<h3>Save your changes?</h3><p>You changed three settings since the last save.</p><p><button type="button">Save changes</button> <button type="button" data-variant="secondary">Discard</button></p><p><a href="#" data-variant="quiet">See what changed</a></p>`,
    specimens: [
      { id: "button", html: `<button type="button">Button</button>` },
      { id: "button", html: `<button type="button" data-variant="secondary">Second choice</button>`, label: "Button, secondary" },
      { id: "button", html: `<button type="button" disabled>Not available</button>`, label: "Button, disabled" },
      { id: "a", html: `<p><a href="#" data-variant="quiet">A quiet link</a></p>`, label: "Link, quiet" },
    ],
  },
  {
    id: "forms",
    name: "Forms",
    combination: "Contact form",
    html: `<form><p><label for="c-name">Name</label><br><input id="c-name" type="text" value="Sam de Vries"></p><p><label for="c-mail">Email</label><br><input id="c-mail" type="email" placeholder="name@example.com"></p><p><label for="c-topic">Topic</label><br><select id="c-topic"><option>A question</option><option>A problem</option></select></p><p><label for="c-text">Message</label><br><textarea id="c-text" rows="3"></textarea></p><fieldset><legend>How should we reply?</legend><label><input type="radio" name="c-reply" checked> Email</label> <label><input type="radio" name="c-reply"> Phone</label></fieldset><p><label><input type="checkbox" checked> Send me a copy</label></p><p><button type="button">Send message</button></p></form>`,
    specimens: [
      { id: "label", html: `<label for="s-l">A label</label>` },
      { id: "input-text", html: `<input type="text" aria-label="Text" value="Text">` },
      { id: "input-email", html: `<input type="email" aria-label="Email" placeholder="name@example.com">` },
      { id: "select", html: `<select aria-label="Choice"><option>First choice</option><option>Second choice</option></select>` },
      { id: "textarea", html: `<textarea aria-label="Message" rows="3">A longer text</textarea>` },
      { id: "input-checkbox", html: `<label><input type="checkbox" checked> Email updates</label>` },
      { id: "input-radio", html: `<label><input type="radio" name="s-r" checked> Email</label> <label><input type="radio" name="s-r"> Phone</label>` },
      { id: "fieldset", html: `<fieldset><legend>Group title</legend><label><input type="checkbox"> One</label></fieldset>` },
    ],
  },
  {
    id: "disclosure",
    name: "Show and hide",
    combination: "Questions and answers",
    html: "<h3>Questions</h3><details open><summary>Can I change my plan later?</summary><p>Yes. The new price starts on the next bill.</p></details><details><summary>How do I cancel?</summary><p>Open your account and choose Cancel plan.</p></details><details><summary>Do you offer refunds?</summary><p>Within thirty days.</p></details>",
    specimens: [
      { id: "details", html: "<details><summary>Closed</summary><p>The hidden text.</p></details>" },
      { id: "summary", html: "<details open><summary>The line you press</summary><p>The text that opens.</p></details>" },
    ],
  },
  {
    id: "media",
    name: "Media",
    combination: "Picture with a caption in text",
    html: `<p>Sales grew in three of the four quarters.</p><figure>${picture}<figcaption>Sales per quarter. The third quarter was flat.</figcaption></figure><p>The last quarter made up for the slow summer.</p>`,
    specimens: [
      { id: "img", html: picture },
      { id: "figure", html: `<figure>${picture}<figcaption>A short caption.</figcaption></figure>` },
      { id: "figcaption", html: "<figure><figcaption>Only the caption.</figcaption></figure>" },
    ],
  },
  {
    id: "data",
    name: "Data",
    combination: "Price table",
    html: `<h3>Plans</h3><table><caption>Monthly price per plan</caption><thead><tr><th scope="col">Plan</th><th scope="col">People</th><th scope="col">Price</th></tr></thead><tbody><tr><th scope="row">Solo</th><td>1</td><td>€9</td></tr><tr><th scope="row">Team</th><td>10</td><td>€49</td></tr><tr><th scope="row">Studio</th><td>50</td><td>€199</td></tr></tbody></table>`,
    specimens: [
      { id: "table", html: `<table><thead><tr><th scope="col">Plan</th><th scope="col">Price</th></tr></thead><tbody><tr><td>Solo</td><td>€9</td></tr></tbody></table>` },
      { id: "caption", html: "<table><caption>A table title</caption><tbody><tr><td>One</td><td>Two</td></tr></tbody></table>" },
      { id: "progress", html: `<progress value="60" max="100" aria-label="Upload">60%</progress>` },
    ],
  },
];

/** Catalog ids used in authored specimen HTML, in reading order. An input is listed by its type. */
export function elementIdsIn(html: string, isKnown: (id: string) => boolean): string[] {
  const ids = [...html.matchAll(/<([a-z][a-z0-9]*)\b([^>]*)>/g)].map(([, tag, attributes]) =>
    tag === "input" ? `input-${attributes.match(/\btype="([^"]+)"/)?.[1] ?? "text"}` : tag);
  return [...new Set(ids)].filter(isKnown);
}
