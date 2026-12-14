import {
	App,
	EventRef,
	FuzzyMatch,
	FuzzySuggestModal,
	Notice,
	renderMatches,
	renderResults,
	SearchMatches,
	SearchMatchPart,
} from "obsidian";
import CitationPlugin from "./main.js";
import { Entry } from "./types.js";

// Stub some methods we know are there..
interface FuzzySuggestModalExt<T> extends FuzzySuggestModal<T> {
	chooser: ChooserExt;
}
interface ChooserExt {
	useSelectedItem(evt: MouseEvent | KeyboardEvent): void;
}

class SearchModal extends FuzzySuggestModal<Entry> {
	plugin: CitationPlugin;
	limit = 50;

	loadingEl?: HTMLElement;

	eventRefs: EventRef[] = [];

	constructor(app: App, plugin: CitationPlugin) {
		super(app);
		this.plugin = plugin;

		this.resultContainerEl.addClass("zoteroModalResults");

		this.inputEl.setAttribute("spellcheck", "false");

		this.loadingEl = this.resultContainerEl.parentElement?.createDiv({
			cls: "zoteroModalLoading",
		});

		this.loadingEl?.createDiv({ cls: "zoteroModalLoadingAnimation" });
		this.loadingEl?.createEl("p", {
			text: "Loading citation database. Please wait...",
		});
	}

	async onOpen() {
		await super.onOpen();

		this.eventRefs = [
			this.plugin.events.on("library-load-start", () => {
				this.setLoading(true);
			}),

			this.plugin.events.on("library-load-complete", () => {
				this.setLoading(false);
			}),
		];

		this.setLoading(this.plugin.isLibraryLoading);

		// Don't immediately register keyevent listeners. If the modal was triggered
		// by an "Enter" keystroke (e.g. via the Obsidian command dialog), this event
		// will be received here erroneously.
		window.setTimeout(() => {
			this.inputEl.addEventListener("keydown", (ev) => this.onInputKeydown(ev));
			this.inputEl.addEventListener("keyup", (ev) => this.onInputKeyup(ev));
		}, 200);
	}

	onClose() {
		this.eventRefs?.forEach((e) => this.plugin.events.offref(e));
	}

	getItems(): Entry[] {
		if (this.plugin.isLibraryLoading) {
			return [];
		}

		return Object.values(this.plugin.library!.entries);
	}

	getItemText(item: Entry): string {
		return `${item.title || "Untitled"} ${item.authorString} ${item.year}`;
	}

	setLoading(loading: boolean): void {
		if (loading) {
			this.loadingEl?.removeClass("d-none");
			this.inputEl.disabled = true;
			this.resultContainerEl.empty();
		} else {
			this.loadingEl?.addClass("d-none");
			this.inputEl.disabled = false;
			this.inputEl.focus();

			// @ts-ignore: not exposed in API.
			// eslint-disable-next-line @typescript-eslint/no-unsafe-call -- Not explosed API
			this.updateSuggestions();
		}
	}

	onChooseItem(item: Entry, evt: MouseEvent | KeyboardEvent): void {
		this.plugin.openLiteratureNote(item.id, false).catch(console.error);
	}

	renderSuggestion({match, item}: FuzzyMatch<Entry>, el: HTMLElement): void {
		const container = el.createDiv({ cls: "zoteroResult" });

		const title = container.createSpan({ cls: "zoteroTitle" });
    const titleString = String(item.title)
    renderResults(title, titleString, match);

		container.createSpan({ cls: "zoteroCitekey", text: item.id });

		const author = container.createSpan({
			cls: item.authorString
				? "zoteroAuthors"
				: "zoteroAuthors zoteroAuthorsEmpty",
		});
    renderResults(author, String(item.authorString), match, -(titleString.length + 1))
	}

	onInputKeydown(ev: KeyboardEvent) {
		if (ev.key == "Tab") {
			ev.preventDefault();
		}
	}

	onInputKeyup(ev: KeyboardEvent) {
		if (ev.key == "Enter" || ev.key == "Tab") {
			(this as unknown as FuzzySuggestModalExt<Entry>).chooser.useSelectedItem(
				ev,
			);
		}
	}
}

export class OpenNoteModal extends SearchModal {
	constructor(app: App, plugin: CitationPlugin) {
		super(app, plugin);

		this.setInstructions([
			{ command: "↑↓", purpose: "to navigate" },
			{ command: "↵", purpose: "to open literature note" },
			{ command: "ctrl ↵", purpose: "to open literature note in a new pane" },
			{ command: "tab", purpose: "open in Zotero" },
			{ command: "shift tab", purpose: "open PDF" },
			{ command: "esc", purpose: "to dismiss" },
		]);
	}

	onChooseItem(item: Entry, evt: MouseEvent | KeyboardEvent): void {
		if (evt instanceof MouseEvent || evt.key == "Enter") {
			const newPane = evt instanceof KeyboardEvent && evt.ctrlKey;
			void this.plugin.openLiteratureNote(item.id, newPane);
		} else if (evt.key == "Tab") {
			if (evt.shiftKey) {
				const files = item.files || [];
				const pdfPaths = files.filter((path) =>
					path.toLowerCase().endsWith("pdf"),
				);
				if (pdfPaths.length == 0) {
					new Notice("This reference has no associated PDF files.");
				} else {
					open(`file://${pdfPaths[0]}`);
				}
			} else {
				open(item.zoteroSelectURI);
			}
		}
	}
}

export class InsertNoteLinkModal extends SearchModal {
	constructor(app: App, plugin: CitationPlugin) {
		super(app, plugin);

		this.setInstructions([
			{ command: "↑↓", purpose: "to navigate" },
			{ command: "↵", purpose: "to insert literature note reference" },
			{ command: "esc", purpose: "to dismiss" },
		]);
	}

	onChooseItem(item: Entry): void {
		this.plugin.insertLiteratureNoteLink(item.id).catch(console.error);
	}
}

export class InsertNoteContentModal extends SearchModal {
	constructor(app: App, plugin: CitationPlugin) {
		super(app, plugin);

		this.setInstructions([
			{ command: "↑↓", purpose: "to navigate" },
			{
				command: "↵",
				purpose: "to insert literature note content in active pane",
			},
			{ command: "esc", purpose: "to dismiss" },
		]);
	}

	onChooseItem(item: Entry): void {
		this.plugin.insertLiteratureNoteContent(item.id).catch(console.error);
	}
}

export class InsertCitationModal extends SearchModal {
	constructor(app: App, plugin: CitationPlugin) {
		super(app, plugin);

		this.setInstructions([
			{ command: "↑↓", purpose: "to navigate" },
			{ command: "↵", purpose: "to insert Markdown citation" },
			{ command: "esc", purpose: "to dismiss" },
		]);
	}

	onChooseItem(item: Entry): void {
		this.plugin.insertMarkdownCitation(item.id).catch(console.error);
	}
}
