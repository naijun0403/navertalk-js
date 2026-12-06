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

import { WebhookOption } from './index';
import { TypedEmitter } from 'tiny-typed-emitter';
import { type WebhookEvent } from './event';
import { isWebhookEventPayload } from '../event';
import fastify, { type FastifyInstance } from 'fastify';

export class WebhookClient extends TypedEmitter<WebhookEvent> {
    private _server: FastifyInstance | null = null;

    constructor(private option: WebhookOption = WebhookOption.createDefault()) {
        super();
    }

    async initialize() {
        if (this._server !== null) throw new Error('Already initialized, please call destroy() first.');

        this._server = fastify(this.option.options ?? {});

        this._server.post(this.option.path, async (request, reply) => {
            if (!isWebhookEventPayload(request.body)) {
                return reply.code(400).send();
            }
            // 톡톡 웹훅은 5초 안에 응답해야 하므로 처리는 기다리지 않고 바로 200을 돌려준다
            this.emit('on_event', request.body);
            return reply.code(200).send();
        });

        try {
            await this._server.listen({ port: this.option.port, host: this.option.host });
        } catch (error) {
            if (error instanceof Error) {
                this.emit('error', error);
                return;
            }
            throw error;
        }
    }

    async destroy() {
        if (this._server === null) throw new Error('Not initialized, please call initialize() first.');
        await this._server.close();
        this._server = null;
    }
}
