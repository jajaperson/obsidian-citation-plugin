import registerPromiseWorker from "promise-worker/register.js";

import { DatabaseType, EntryData, loadEntries } from "./types.js";

registerPromiseWorker(
	(msg: { databaseRaw: string; databaseType: DatabaseType }): EntryData[] => {
		return loadEntries(msg.databaseRaw, msg.databaseType);
	},
);
