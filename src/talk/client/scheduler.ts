/*
 * Copyright 2026 naijun0403
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

export interface EventSchedulerOptions {
    maxConcurrency: number;
    sequentialPerKey: boolean;
}

export class EventScheduler {
    private readonly tails = new Map<string, Promise<void>>();
    private readonly waiters: Array<() => void> = [];
    private active = 0;

    constructor(
        private readonly options: EventSchedulerOptions,
        private readonly onError: (error: unknown) => void,
    ) {
        if (Number.isNaN(options.maxConcurrency) || options.maxConcurrency < 1) {
            throw new RangeError(`maxConcurrency must be >= 1, got ${options.maxConcurrency}`);
        }
    }

    schedule(key: string, task: () => Promise<void>): Promise<void> {
        if (!this.options.sequentialPerKey) {
            return this.run(task);
        }

        const previous = this.tails.get(key) ?? Promise.resolve();
        const current = previous.then(() => this.run(task));
        this.tails.set(key, current);

        void current.then(() => {
            if (this.tails.get(key) === current) {
                this.tails.delete(key);
            }
        });

        return current;
    }

    private async run(task: () => Promise<void>): Promise<void> {
        await this.acquire();
        try {
            await task();
        } catch (error) {
            this.onError(error);
        } finally {
            this.release();
        }
    }

    private async acquire(): Promise<void> {
        if (this.active < this.options.maxConcurrency) {
            this.active++;
            return;
        }
        // release()가 슬롯을 그대로 넘겨준다
        await new Promise<void>(resolve => this.waiters.push(resolve));
    }

    private release(): void {
        const next = this.waiters.shift();
        if (next !== undefined) {
            next();
            return;
        }
        this.active--;
    }
}
