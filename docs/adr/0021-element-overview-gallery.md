---
status: accepted
supersedes: ADR-0011
amends: ADR-0017
---

# The Element Overview Is A Gallery With A Side Panel

The page at `/framework/elements` shows elements in families. Each family starts with one realistic combination, such as a form or a question with two buttons, followed by its single elements. People judge a style by how elements look together, and the Guided Gallery from ADR 0011 only showed them one at a time.

Choosing an element opens a side panel with its Element Guidance and the existing Treatment editor. On this page the editor moves out of the Settings bar, so the CSS sits next to the result. Other Framework pages keep it in the Settings bar. There is one editor, not a copy.

The complete searchable list of elements stays below the gallery, with the same fragment links.

ADR 0017 limited Draft Treatments to an isolated specimen. They may now also appear inside a combination, where the element's name button is labelled "Unfinished". Draft Treatments still stay out of every export.

The dark switch is a first try at dark colors for this page only. It is not exported and does not settle the Framework's dark mode.

We considered a canvas that people can pan and zoom, and rejected it. It is hard to use with a keyboard or on a phone, and a normal page already shows everything.
