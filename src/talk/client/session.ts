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

    /**
     * TalkChannel은 상태 없는 얇은 핸들이라 캐시하지 않고 매번 만든다.
     * (유저별로 Map에 보관하면 지워지지 않아 유저 수만큼 메모리가 계속 늘어난다)
     */
    getChannel(userId: string): TalkChannel {
        return new TalkChannel(userId, this);
    }

    /**
     * 톡톡 API는 결과를 HTTP 상태가 아니라 바디의 `success`로 알려주므로
     * EventResult 형식의 바디면 그대로 반환하고, 그 외(네트워크 오류, 타임아웃, HTML 에러 페이지 등)는
     * TalkRequestError를 던진다.
     */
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
            // signal은 응답 바디를 읽는 동안에도 유지되므로 text()까지 타임아웃이 적용된다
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
