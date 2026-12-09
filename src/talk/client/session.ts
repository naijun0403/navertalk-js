/*
 * Copyright 2024 naijun0403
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

import { type ClientOptions } from './index';
import { type EventResult, TalkRequestError } from '../../request';
import { TalkChannel } from '../channel';
import { type OutgoingEvent } from '../../event';

export class TalkClientSession {
    constructor(
        private _authorization: string,
        private _options: ClientOptions
    ) {}

    getChannel(userId: string): TalkChannel {
        return new TalkChannel(userId, this);
    }

    // 톡톡 API는 결과를 HTTP 상태가 아니라 바디의 success로 알려준다
    async requestEvent<T extends OutgoingEvent>(event: T): Promise<EventResult> {
        const { status, body } = await this.post('/chatbot/v1/event', event);

        const result = parseEventResult(body);
        if (result === undefined) {
            throw new TalkRequestError(`TalkTalk API returned an unexpected response (HTTP ${status})`, status, body);
        }
        return result;
    }

    private async post(path: string, payload: unknown): Promise<{ status: number; body: string }> {
        const timeout = this._options.requestTimeout;

        try {
            const response = await fetch(`${this._options.talkHost}${path}`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json;charset=UTF-8',
                    'Authorization': this._authorization
                },
                body: JSON.stringify(payload),
                signal: AbortSignal.timeout(timeout),
            });
            return { status: response.status, body: await response.text() };
        } catch (error) {
            const reason = error instanceof Error && error.name === 'TimeoutError'
                ? `timed out after ${timeout}ms`
                : 'network error';
            throw new TalkRequestError(`TalkTalk API request failed: ${reason}`, undefined, undefined, { cause: error });
        }
    }
}

function parseEventResult(body: string): EventResult | undefined {
    let parsed: unknown;
    try {
        parsed = JSON.parse(body);
    } catch {
        return undefined;
    }

    if (typeof parsed === 'object' && parsed !== null && typeof (parsed as Partial<EventResult>).success === 'boolean') {
        return parsed as EventResult;
    }
    return undefined;
}
