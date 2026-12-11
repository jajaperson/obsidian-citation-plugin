import {
	FileSystemAdapter,
	MarkdownView,
	Editor,
	normalizePath,
	Plugin,
	TAbstractFile,
	TFile,
} from "obsidian";
import * as path from "path";
import * as chokidar from "chokidar";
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
		await this.init();
	}

	async init(): Promise<void> {
		// Load library for the first time
		await this.loadLibrary();

		// Set up a watcher to refresh whenever the export is updated
		try {
			// Wait until files are finished being written before going ahead with
			// the refresh -- here, we request that `change` events be accumulated
			// until nothing shows up for 500 ms
			// TODO magic number
			const watchOptions = {
				awaitWriteFinish: {
					stabilityThreshold: 500,
				},
			};

			chokidar
				.watch(
					this.resolveLibraryPath(this.settings.citationExportPath),
					watchOptions,
				)
				.on("change", () => {
					void this.loadLibrary();
				});
		} catch {
			this.loadErrorNotifier.show();
		}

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

	/**
	 * Resolve a provided library path, allowing for relative paths rooted at
	 * the vault directory.
	 */
	resolveLibraryPath(rawPath: string): string {
		const vaultRoot =
			this.app.vault.adapter instanceof FileSystemAdapter
				? this.app.vault.adapter.getBasePath()
				: "/";
		return path.resolve(vaultRoot, rawPath);
	}

	async loadLiteratureNoteTemplateString(): Promise<string> {
		if (!this.settings.literatureNoteTemplateFile) return DEFAULT_TEMPLATE;

		const filePath = this.resolveLibraryPath(
			this.settings.literatureNoteTemplateFile,
		);
		const buffer = await FileSystemAdapter.readLocalFile(filePath);
		this.loadErrorNotifier.hide();
		const dataView = new DataView(buffer);
		const decoder = new TextDecoder("utf8");
		const value = decoder.decode(dataView);
		return value;
	}

	async loadLibrary(): Promise<Library | void> {
		console.debug("Citation plugin: Reloading library");

		const filePath = this.resolveLibraryPath(this.settings.citationExportPath);

		// Unload current library.
		this.events.trigger("library-load-start");
		this.library = undefined;

		try {
			const buffer = await FileSystemAdapter.readLocalFile(filePath);
			// If there is a remaining error message, hide it
			this.loadErrorNotifier.hide();

			// Decode file as UTF-8.
			const dataView = new DataView(buffer);
			const decoder = new TextDecoder("utf8");
			const value = decoder.decode(dataView);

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
		// TODO escape note title
		return path.join(this.settings.literatureNoteFolder, `${title}.md`);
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
		this.getOrCreateLiteratureNoteFile(citekey)
			.then(async (file: TFile) => {
				await this.app.workspace.getLeaf(newPane).openFile(file);
			})
			.catch(console.error);
	}

	async insertLiteratureNoteLink(citekey: string): Promise<void> {
		this.getOrCreateLiteratureNoteFile(citekey)
			.then((file: TFile) => {
				// @ts-ignore: Not exposed API
				// eslint-disable-next-line @typescript-eslint/no-unsafe-call -- Not exposed API
				const useMarkdown = this.app.vault.getConfig(
					"useMarkdownLinks",
				) as boolean;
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
			})
			.catch(console.error);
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
