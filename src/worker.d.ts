// The ?w is to stop this conflicting with the actual ts file.
declare module "*.worker.js?w" {
	const WorkerFactory: new () => Worker;
	export default WorkerFactory;
}
