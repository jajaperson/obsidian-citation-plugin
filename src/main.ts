import {
	MarkdownView,
	Editor,
	normalizePath,
	Plugin,
	TAbstractFile,
	TFile,
} from "obsidian";
import CitationsWorker from "./citations.worker.js?w";

import {
	compile as compileTemplate,
	TemplateDelegate as Template,
} from "handlebars";

import CitationEvents from "./events.js";
import {
	InsertCitationModal,
	InsertNoteLinkModal,
	InsertNoteContentModal,
	OpenNoteModal,
} from "./modals.js";
import {
	CitationSettingTab,
	CitationsPluginSettings,
	DEFAULT_SETTINGS,
} from "./settings.js";
import {
	EntryBibLaTeXAdapter,
	EntryCSLAdapter,
	Library,
	EntryDataBibLaTeX,
	EntryDataCSL,
	Entries,
} from "./types.js";
import {
	DISALLOWED_FILENAME_CHARACTERS_RE,
	Notifier,
	WorkerManager,
	WorkerManagerBlocked,
} from "./util.js";

const DEFAULT_TEMPLATE = `---
title: {{title}}
authors: {{authorString}}
year: {{year}}
---

`;

export default class CitationPlugin extends Plugin {
	settings: CitationsPluginSettings = DEFAULT_SETTINGS;
	library?: Library;

	// Template compilation options
	private templateSettings = {
		noEscape: true,
	};

	private loadWorker = new WorkerManager(new CitationsWorker(), {
		blockingChannel: true,
	});

	events = new CitationEvents();

	loadErrorNotifier = new Notifier(
		"Unable to load citations. Please update Citations plugin settings.",
	);
	literatureNoteErrorNotifier = new Notifier(
		"Unable to access literature note. Please check that the literature note folder exists, or update the Citations plugin settings.",
	);

	get editor(): Editor | undefined {
		const view = this.app.workspace.getActiveViewOfType(MarkdownView);
		return view?.editor;
	}

	async loadSettings(): Promise<void> {
		const userSettings =
			(await this.loadData()) as Partial<CitationsPluginSettings>;
		this.settings = { ...DEFAULT_SETTINGS, ...userSettings };
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}

	async onload() {
		await this.loadSettings();
		this.app.workspace.onLayoutReady(async () => await this.init());
	}

	async init(): Promise<void> {
		// Load library for the first time
		await this.loadLibrary();

		// Set up a watcher to refresh whenever the export is updated
		this.app.vault.on("modify", async (file) => {
			if (
				normalizePath(file.path) ===
				normalizePath(this.settings.citationExportPath)
			) {
				await this.loadLibrary();
			}
		});

		this.addCommand({
			id: "open-literature-note",
			name: "Open literature note",
			callback: () => {
				const modal = new OpenNoteModal(this.app, this);
				modal.open();
			},
		});

		this.addCommand({
			id: "update-bib-data",
			name: "Refresh citation database",
			callback: async () => {
				await this.loadLibrary();
			},
		});

		this.addCommand({
			id: "insert-citation",
			name: "Insert literature note link",
			callback: () => {
				const modal = new InsertNoteLinkModal(this.app, this);
				modal.open();
			},
		});

		this.addCommand({
			id: "insert-literature-note-content",
			name: "Insert literature note content in the current pane",
			callback: () => {
				const modal = new InsertNoteContentModal(this.app, this);
				modal.open();
			},
		});

		this.addCommand({
			id: "insert-markdown-citation",
			name: "Insert Markdown citation",
			callback: () => {
				const modal = new InsertCitationModal(this.app, this);
				modal.open();
			},
		});

		this.addSettingTab(new CitationSettingTab(this.app, this));
	}

	async loadLiteratureNoteTemplateString(): Promise<string> {
		if (!this.settings.literatureNoteTemplatePath) return DEFAULT_TEMPLATE;

		const templateFile = this.app.vault.getFileByPath(
			normalizePath(this.settings.literatureNoteTemplatePath),
		);

		if (templateFile == null) return DEFAULT_TEMPLATE;

		return await this.app.vault.cachedRead(templateFile);
	}

	async loadLibrary(): Promise<Library | void> {
		console.debug("Citation plugin: Reloading library");

		// Unload current library.
		this.events.trigger("library-load-start");
		this.library = undefined;

		try {
			const value = await this.app.vault.cachedRead(this.citationExportFile);
			// If there is a remaining error message, hide it
			this.loadErrorNotifier.hide();

			let entries: Entries = {};

			const entriesList: EntryDataBibLaTeX[] | EntryDataCSL[] =
				await this.loadWorker.post({
					databaseRaw: value,
					databaseType: this.settings.citationExportFormat,
				});

			for (const e of entriesList) {
				if (this.settings.citationExportFormat === "biblatex") {
					const entry = e as EntryDataBibLaTeX;
					entries[entry.key] = new EntryBibLaTeXAdapter(entry);
				} else {
					const entry = e as EntryDataCSL;
					entries[entry.id] = new EntryCSLAdapter(entry);
				}
			}

			this.library = new Library(entries);

			console.debug(
				`Citation plugin: successfully loaded library with ${this.library.size} entries.`,
			);

			this.events.trigger("library-load-complete");

			return this.library;
		} catch (e) {
			if (e instanceof WorkerManagerBlocked) {
				// Silently catch WorkerManager error, which will be thrown if the
				// library is already being loaded
				return;
			}

			console.error(e);
			this.loadErrorNotifier.show();

			return;
		}
	}

	get citationExportFile(): TFile {
		const file = this.app.vault.getFileByPath(
			normalizePath(this.settings.citationExportPath),
		);
		if (file == null) {
			throw new Error(
				`Could not find file at ${this.settings.citationExportPath}`,
			);
		} else {
			return file;
		}
	}

	/**
	 * Returns true iff the library is currently being loaded on the worker thread.
	 */
	get isLibraryLoading(): boolean {
		return this.loadWorker.blocked;
	}

	get literatureNoteTitleTemplate(): Template {
		return compileTemplate(
			this.settings.literatureNoteTitleTemplate,
			this.templateSettings,
		);
	}

	async getLiteratureNoteContentTemplate(): Promise<Template> {
		return compileTemplate(
			await this.loadLiteratureNoteTemplateString(),
			this.templateSettings,
		);
	}

	get markdownCitationTemplate(): Template {
		return compileTemplate(
			this.settings.markdownCitationTemplate,
			this.templateSettings,
		);
	}

	getTitleForCitekey(citekey: string): string {
		const unsafeTitle = this.literatureNoteTitleTemplate(
			this.library?.getTemplateVariablesForCitekey(citekey),
		);
		return unsafeTitle.replace(DISALLOWED_FILENAME_CHARACTERS_RE, "_");
	}

	getPathForCitekey(citekey: string): string {
		const title = this.getTitleForCitekey(citekey);
		return normalizePath(`${this.settings.literatureNoteFolder}/${title}.md`);
	}

	async getInitialContentForCitekey(citekey: string): Promise<string> {
		const literatureNoteTemplate =
			await this.getLiteratureNoteContentTemplate();
		return literatureNoteTemplate(
			this.library?.getTemplateVariablesForCitekey(citekey),
		);
	}

	getMarkdownCitationForCitekey(citekey: string): string {
		return this.markdownCitationTemplate(
			this.library?.getTemplateVariablesForCitekey(citekey),
		);
	}

	/**
	 * Run a case-insensitive search for the literature note file corresponding to
	 * the given citekey. If no corresponding file is found, create one.
	 */
	async getOrCreateLiteratureNoteFile(citekey: string): Promise<TFile> {
		const path = this.getPathForCitekey(citekey);
		const normalizedPath = normalizePath(path);

		let file: TAbstractFile | undefined =
			this.app.vault.getAbstractFileByPath(normalizedPath) || undefined;
		if (file == null) {
			// First try a case-insensitive lookup.
			const matches = this.app.vault
				.getMarkdownFiles()
				.filter((f) => f.path.toLowerCase() == normalizedPath.toLowerCase());
			if (matches.length > 0) {
				file = matches[0];
			} else {
				try {
					file = await this.app.vault.create(
						path,
						await this.getInitialContentForCitekey(citekey),
					);
				} catch (exc) {
					this.literatureNoteErrorNotifier.show();
					throw exc;
				}
			}
		}

		if (file instanceof TFile) return file;
		else throw new TypeError("File object has incorrect type");
	}

	async openLiteratureNote(citekey: string, newPane: boolean): Promise<void> {
		try {
			const file = await this.getOrCreateLiteratureNoteFile(citekey);
			await this.app.workspace.getLeaf(newPane).openFile(file);
		} catch (e) {
			console.error(e);
		}
	}

	async insertLiteratureNoteLink(citekey: string): Promise<void> {
		try {
			const file = await this.getOrCreateLiteratureNoteFile(citekey);
			const useMarkdown = this.app.vault.getConfig("useMarkdownLinks");
			const title = this.getTitleForCitekey(citekey);

			let linkText: string;
			if (useMarkdown) {
				const uri = encodeURI(
					this.app.metadataCache.fileToLinktext(file, "", false),
				);
				linkText = `[${title}](${uri})`;
			} else {
				linkText = `[[${title}]]`;
			}

			this.editor?.replaceSelection(linkText);
		} catch (e) {
			console.error(e);
		}
	}

	/**
	 * Format literature note content for a given reference and insert in the
	 * currently active pane.
	 */
	async insertLiteratureNoteContent(citekey: string): Promise<void> {
		const content = await this.getInitialContentForCitekey(citekey);
		this.editor?.replaceRange(content, this.editor.getCursor());
	}

	async insertMarkdownCitation(citekey: string): Promise<void> {
		const citation = this.getMarkdownCitationForCitekey.bind(this)(citekey);

		this.editor?.replaceRange(citation, this.editor.getCursor());
	}
}
