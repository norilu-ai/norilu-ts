export interface paths {
    "/api/norilu/conversations/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        get: operations["readConversation"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/norilu/conversations/{id}/messages": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["streamReply"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        Conversation: {
            id: string;
            /** @enum {string} */
            status: "idle" | "in_progress" | "waiting" | "requires_action" | "failed" | "cancelled";
            turns: components["schemas"]["Turn"][];
        };
        Turn: {
            id: string;
            /** @enum {string} */
            status: "in_progress" | "waiting" | "completed" | "requires_action" | "failed" | "cancelled";
            output: string | null;
        };
        Message: {
            input: string;
        };
        ChatError: {
            error: {
                code: string;
            };
        };
        ChatEvent: {
            /** @constant */
            type: "progress";
        } | {
            /** @constant */
            type: "text";
            delta: string;
        } | {
            /** @constant */
            type: "result";
            turn: components["schemas"]["Turn"];
        } | {
            /** @constant */
            type: "unconfirmed";
        };
    };
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    readConversation: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The authorized snapshot. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Conversation"];
                };
            };
            /** @description The application could not serve this request. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ChatError"];
                };
            };
            /** @description The application could not serve this request. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ChatError"];
                };
            };
            /** @description The application could not serve this request. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ChatError"];
                };
            };
            /** @description The application could not serve this request. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ChatError"];
                };
            };
            /** @description The application could not serve this request. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ChatError"];
                };
            };
            /** @description The application could not serve this request. */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ChatError"];
                };
            };
            /** @description The application could not serve this request. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ChatError"];
                };
            };
        };
    };
    streamReply: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["Message"];
            };
        };
        responses: {
            /** @description A projected reply stream. Read the saved snapshot after interruption. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "text/event-stream": unknown;
                };
            };
            /** @description The application could not serve this request. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ChatError"];
                };
            };
            /** @description The application could not serve this request. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ChatError"];
                };
            };
            /** @description The application could not serve this request. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ChatError"];
                };
            };
            /** @description The application could not serve this request. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ChatError"];
                };
            };
            /** @description The application could not serve this request. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ChatError"];
                };
            };
            /** @description The application could not serve this request. */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ChatError"];
                };
            };
            /** @description The application could not serve this request. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ChatError"];
                };
            };
        };
    };
}
