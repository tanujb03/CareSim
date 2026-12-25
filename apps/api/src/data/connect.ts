import { MongoClient, type MongoClientOptions } from 'mongodb';

/**
 * How long one wait for the database may take: for its answer, a connection, or a server that answers at all.
 * The driver asks a second time by itself, so a person hears "We can't save right now" after about twice this.
 */
export const PATIENCE = 5000;

/** For the scripts at the start: nobody waits for a page yet, and making an index can take long. */
export const PATIENCE_AT_START = 60_000;

/**
 * Every connection of the API is made here, because the driver waits for ever by itself.
 * Not with `timeoutMS`: driver 7.10 still takes it, and does nothing with it.
 */
export const connectTo = (uri: string, patience = PATIENCE, more: MongoClientOptions = {}): MongoClient =>
  new MongoClient(uri, {
    serverSelectionTimeoutMS: patience,
    connectTimeoutMS: patience,
    waitQueueTimeoutMS: patience,
    socketTimeoutMS: patience,
    ...more,
  });
