import { processRollupQueueBatch } from "./rollup.repository.js";

const ROLLUP_BATCH_SIZE = 5000;
const ROLLUP_INTERVAL_MS = 1000;

type Logger = {
  info: (message: string) => void;
  error: (error: unknown, message: string) => void;
};

export function startRollupWorker(logger: Logger): () => void {
  let timer: NodeJS.Timeout | undefined;
  let stopped = false;

  const run = async () => {
    try {
      const processed = await processRollupQueueBatch(
        ROLLUP_BATCH_SIZE,
      );

      if (processed > 0) {
        logger.info(`Processed ${processed} rollup queue rows`);
      }
    } catch (error) {
      logger.error(error, "Rollup worker failed");
    } finally {
      if (!stopped) {
        timer = setTimeout(run, ROLLUP_INTERVAL_MS);
      }
    }
  };

  timer = setTimeout(run, ROLLUP_INTERVAL_MS);

  return () => {
    stopped = true;

    if (timer) {
      clearTimeout(timer);
    }
  };
}