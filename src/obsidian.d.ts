/** Type definitions for non-public Obsidian API */

import "obsidian";

declare module "obsidian" {
	export * from "obsidian";

	export interface FuzzySuggestModal<T> extends FuzzySuggestModal<T> {
		chooser: Chooser;
		updateSuggestions(): void;
	}

	export interface Chooser {
		useSelectedItem(evt: MouseEvent | KeyboardEvent): void;
	}

	export interface Vault extends Vault {
		getConfig(option: "useMarkdownLinks"): boolean;
	}

	export declare namespace Notice {
		const DISAPPEARING_CLASS: string;
	}
}
