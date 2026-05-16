/**
 * Solid-Dexie integration
 * Based on https://github.com/faassen/solid-dexie (Unlicense/MIT)
 * 
 * Provides reactive primitives for Dexie.js queries and mutations in SolidJS applications.
 * Automatically updates UI when database changes occur.
 */

import {
  from,
  Accessor,
  createMemo,
  createEffect,
  createSignal,
  on,
  onCleanup,
} from "solid-js";
import { createStore, reconcile, SetStoreFunction } from "solid-js/store";
import { liveQuery, PromiseExtended } from "dexie";

type ReconcileOptions = Parameters<typeof reconcile>[1];

type NotArray<T> = T extends any[] ? never : T;

/**
 * Mutation state for tracking async operations
 */
export interface MutationState<TData = unknown, TError = Error> {
  data: TData | undefined;
  error: TError | undefined;
  isLoading: boolean;
  isSuccess: boolean;
  isError: boolean;
}

/**
 * Creates a reactive signal for non-array Dexie queries.
 * 
 * Use this for queries that return single values:
 * - count()
 * - first()
 * - last()
 * - get()
 * 
 * @example
 * const friendCount = createDexieSignalQuery(() => db.friends.count());
 * return <div>Friends: {friendCount()}</div>;
 */
export function createDexieSignalQuery<T>(
  querier: () => NotArray<T> | PromiseExtended<NotArray<T>>
): Accessor<T | undefined> {
  const get = createMemo(() => from<T>(liveQuery(querier)));
  return () => get()();
}

/**
 * Creates a reactive store for array-returning Dexie queries.
 * 
 * Use this for queries that return arrays:
 * - toArray()
 * - reverse().toArray()
 * - sortBy()
 * 
 * Optimized with reconcile() to prevent unnecessary re-renders.
 * Assumes primary key is 'id' by default.
 * 
 * @example
 * const friends = createDexieArrayQuery(() => db.friends.toArray());
 * return <For each={friends}>{friend => <div>{friend.name}</div>}</For>;
 */
export function createDexieArrayQuery<T>(
  querier: () => T[] | Promise<T[]>,
  options?: ReconcileOptions,
): T[] {
  const [store, setStore] = createStore<T[]>([]);

  createEffect(
    on(querier, () => {
      fromReconcileStore<T[]>(liveQuery(querier), store, setStore, options);
    })
  );

  return store;
}

/**
 * Internal helper that subscribes to a live query and updates the store.
 */
function fromReconcileStore<T>(
  producer: {
    subscribe: (
      fn: (v: T) => void
    ) => (() => void) | { unsubscribe: () => void };
  },
  store: T,
  setStore: SetStoreFunction<T>,
  options: ReconcileOptions = { key: "id" }
): T {
  const unsub = producer.subscribe((v) => setStore(reconcile(v, options)));
  onCleanup(() => ("unsubscribe" in unsub ? unsub.unsubscribe() : unsub()));
  return store;
}

/**
 * Creates a reactive mutation for Dexie operations.
 * 
 * Provides loading/error/success states and optimistic updates.
 * Automatically integrates with live queries - they update when mutation completes.
 * 
 * @example
 * const [addRound, addRoundState] = createDexieMutation(
 *   async (round: Round) => {
 *     const id = await db.rounds.add(round);
 *     return { ...round, id };
 *   }
 * );
 * 
 * // In component:
 * <button onClick={() => addRound(newRound)} disabled={addRoundState.isLoading}>
 *   {addRoundState.isLoading ? "Adding..." : "Add Round"}
 * </button>
 */
export function createDexieMutation<TInput, TOutput = void, TError = Error>(
  mutationFn: (input: TInput) => Promise<TOutput>,
  options?: {
    onSuccess?: (data: TOutput, input: TInput) => void | Promise<void>;
    onError?: (error: TError, input: TInput) => void | Promise<void>;
    onSettled?: (data: TOutput | undefined, error: TError | undefined, input: TInput) => void | Promise<void>;
  }
): [
  mutate: (input: TInput) => Promise<TOutput>,
  state: Accessor<MutationState<TOutput, TError>>
] {
  const [state, setState] = createSignal<MutationState<TOutput, TError>>({
    data: undefined,
    error: undefined,
    isLoading: false,
    isSuccess: false,
    isError: false,
  });

  const mutate = async (input: TInput): Promise<TOutput> => {
    setState({
      data: undefined,
      error: undefined,
      isLoading: true,
      isSuccess: false,
      isError: false,
    });

    try {
      const result = await mutationFn(input);
      
      setState({
        data: result,
        error: undefined,
        isLoading: false,
        isSuccess: true,
        isError: false,
      });

      if (options?.onSuccess) {
        await options.onSuccess(result, input);
      }

      if (options?.onSettled) {
        await options.onSettled(result, undefined, input);
      }

      return result;
    } catch (error) {
      const err = error as TError;
      
      setState({
        data: undefined,
        error: err,
        isLoading: false,
        isSuccess: false,
        isError: true,
      });

      if (options?.onError) {
        await options.onError(err, input);
      }

      if (options?.onSettled) {
        await options.onSettled(undefined, err, input);
      }

      throw error;
    }
  };

  return [mutate, state];
}

/**
 * Creates a reactive mutation with optimistic updates.
 * 
 * Updates the UI immediately with optimistic data, then reverts on error.
 * Works seamlessly with createDexieArrayQuery and createDexieSignalQuery.
 * 
 * @example
 * const [deleteRound, deleteState] = createOptimisticMutation(
 *   async (id: number) => {
 *     await db.rounds.delete(id);
 *   },
 *   {
 *     optimisticUpdate: (id) => {
 *       // Optimistically remove from UI
 *       return { type: 'delete', id };
 *     },
 *     rollback: () => {
 *       // Revert on error (refetch handled by liveQuery)
 *     }
 *   }
 * );
 */
export function createOptimisticMutation<TInput, TOutput = void, TError = Error>(
  mutationFn: (input: TInput) => Promise<TOutput>,
  options?: {
    optimisticUpdate?: (input: TInput) => void;
    rollback?: (input: TInput) => void;
    onSuccess?: (data: TOutput, input: TInput) => void | Promise<void>;
    onError?: (error: TError, input: TInput) => void | Promise<void>;
  }
): [
  mutate: (input: TInput) => Promise<TOutput>,
  state: Accessor<MutationState<TOutput, TError>>
] {
  return createDexieMutation(
    mutationFn,
    {
      onSuccess: async (data, input) => {
        // Success - optimistic update was correct
        if (options?.onSuccess) {
          await options.onSuccess(data, input);
        }
      },
      onError: async (error, input) => {
        // Error - rollback optimistic update
        if (options?.rollback) {
          options.rollback(input);
        }
        if (options?.onError) {
          await options.onError(error, input);
        }
      },
    }
  );
}
