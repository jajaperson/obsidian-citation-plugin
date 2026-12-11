import { App, PluginSettingTab, SettingDefinitionItem } from "obsidian";

import CitationPlugin from "./main.js";

export interface CitationsPluginSettings {
	literatureNoteTitleTemplate: string;
	literatureNoteFolder: string;
	literatureNoteTemplateFile?: string;
	markdownCitationTemplate: string;
	citationExportPath: string;
	citationExportFormat: "csl-json" | "biblatex";
}

export const DEFAULT_SETTINGS: CitationsPluginSettings = {
	literatureNoteTitleTemplate: "@{{citekey}}",
	literatureNoteFolder: "Reading notes",
	markdownCitationTemplate: "[@{{citekey}}]",
	citationExportPath: "citations.bib",
	citationExportFormat: "biblatex",
};

export class CitationSettingTab extends PluginSettingTab {
	plugin: CitationPlugin;

	constructor(app: App, plugin: CitationPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		return [
			{
				name: "Title template",
				desc: "Format for literature note titles.",
				control: {
					type: "text",
					key: "literatureNoteTitleTemplate",
					defaultValue: "@{{citekey}}",
				},
			},
			{
				name: "Literature note folder",
				desc: "Folder for literature notes.",
				control: {
					type: "folder",
					key: "literatureNoteFolder",
					defaultValue: "Reading notes",
				},
			},
			{
				name: "Literature note template",
				desc: "Location of the template for literature note template",
				control: { type: "file", key: "literatureNoteTemplateFile" },
			},
			{
				name: "Citation template",
				control: {
					type: "text",
					key: "markdownCitationTemplate",
					defaultValue: "[@{{citekey}}]",
				},
			},
			{
				name: "Citation database",
				control: {
					type: "file",
					key: "citationExportPath",
					defaultValue: "citations.bib",
				},
			},
			{
				name: "Database format",
				control: {
					type: "dropdown",
					options: { "csl-json": "CSL JSON", biblatex: "BibLaTeX" },
					defaultValue: "biblatex",
					key: "citationExportFormat",
				},
			},
		];
	}
}
