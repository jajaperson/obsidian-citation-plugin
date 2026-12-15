# Citations redux

This is an up-to-date, LLM-free fork of the no-longer maintained [Citations](https://community.obsidian.md/plugins/obsidian-citation-plugin):
An [Obsidian](https://obsidian.md) plugin which integrates your academic reference manager with the Obsidian editing experience.

![Demo of the "Open literature note" modal, showing the search term "monoidal" with various results.](Screenshot.png)

The plugin supports reading bibliographies in [BibTeX / BibLaTeX `.bib` format][4] and [CSL-JSON format][1].

## Differences from the original plugin

- We use native Obsidian features to watch for file changes &c., so this version supports mobile.
- We use a template file for literature notes rather than a textarea in the settings pane.
- We do not have keybindings for any commands by default.
  You can set them however you like, or use the command pane instead.

## Setup

This plugin requires Obsidian 1.13.0 or higher.

Once the plugin is installed, you must provide it with a bibliography file:

- If you use **Zotero** with [Better BibTeX][2]:
  - Select a collection in Zotero's left sidebar that you want to export.
  - Click `File` -> `Export library ...`. Select `Better BibLaTeX` or `Better CSL JSON` as the format,
    and make sure the export location is within your vault.
    We recommend using the BibLaTeX export unless you experience performance issues.
    The BibLaTeX format includes more information that you can reference from Obsidian, such as associated PDF attachments, but loads more slowly than the JSON export.
  - You can optionally choose "Keep updated" to automatically re-export the collection --- this is recommended!
- If you use other reference managers, check their documentation for BibLaTeX or CSL-JSON export support.

Now open the Obsidian preferences and view the "Citations redux" tab.
Set the "Citation database" option to the file you exported, and set "Database format" appropriately.

## Usage

The plugin offers four simple features:

1. **Open literature note**: automatically create or open a literature note for a particular reference. The title, folder, and initial content of the note can be configured in the plugin settings.
2. **Insert literature note reference**: insert a link to the literature note corresponding to a particular reference.
3. **Insert literature note content in the current pane**: insert content describing a particular reference into the current pane. (This can be useful for updating literature notes you already have but which are missing reference information.)
4. **Insert Markdown citation**: insert a [Pandoc-style citation][3] for a particular reference. (The exact format of the citation can be configured in the plugin settings.)

### Templates

You can set up your own template for both the title and content of literature notes. The following variables can be used:

```
* {{citekey}}
* {{abstract}}
* {{authorString}}
* {{containerTitle}}
* {{DOI}}
* {{eprint}}
* {{eprinttype}}
* {{eventPlace}}
* {{page}}
* {{publisher}}
* {{publisherPlace}}
* {{title}}
* {{titleShort}}
* {{URL}}
* {{year}}
* {{zoteroSelectURI}}
```

For example, your literature note title template can simply be `@{{citekey}}` and the content template can look like:

```
---
title: {{title}}
authors: {{authorString}}
year: {{year}}
---
{{abstract}}
```

## License

MIT License.

## Contributors

- Jon Gauthier ([hans](https://github.com/hans))
- [raineszm](https://github.com/raineszm)
- [Luke Murray](https://lukesmurray.com/)
- [valmaev](https://github.com/valmaev)
- [James Jensen](https://jaj.sh)

[1]: https://github.com/citation-style-language/schema#csl-json-schema
[2]: https://retorque.re/zotero-better-bibtex/
[3]: https://pandoc.org/MANUAL.html#extension-citations
[4]: http://www.bibtex.org/
