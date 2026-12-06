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
    /** 동시에 실행할 수 있는 작업의 최대 개수 (Infinity 허용) */
    maxConcurrency: number;
    /** 같은 키의 작업을 도착 순서대로 하나씩 실행할지 여부 */
    sequentialPerKey: boolean;
}

/**
 * 웹훅 이벤트 처리 스케줄러
 *
 * - 같은 키(유저)의 작업은 도착 순서대로 하나씩 실행한다.
 *   빠르게 연달아 온 메시지의 핸들러가 await 지점마다 섞여 실행되면서 대화 상태가 꼬이는 것을 막는다.
 * - 전체 동시 실행 개수를 maxConcurrency로 제한한다.
 * - 작업에서 난 에러는 onError로 넘기므로 schedule()이 반환하는 Promise는 reject되지 않는다.
 */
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
            // 뒤에 이어진 작업이 없으면 키를 지워서 유저 수만큼 Map이 커지지 않게 한다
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
        // 슬롯은 release()에서 그대로 넘겨받으므로 active를 따로 올리지 않는다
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
