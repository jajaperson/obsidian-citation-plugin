declare module "promise-worker" {
	export default class PromiseWorker {
		constructor(worker: Worker);
		postMessage<T = unknown>(message: unknown): Promise<T>;
	}
}

declare module "promise-worker/register.js" {
	export default function registerPromiseWorker<
		TMessageIn = unknown,
		TMessageOut = unknown,
	>(
		callback: (message: TMessageIn) => Promise<TMessageOut> | TMessageOut,
	): void;
}
