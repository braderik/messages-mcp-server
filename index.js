#!/usr/bin/env node

/**
 * Messages MCP Server
 * Provides access to macOS Messages app for SMS and iMessage retrieval
 */

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { execSync } from 'node:child_process';
import { writeFileSync, unlinkSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

class MessagesServer {
    constructor() {
        this.server = new Server(
            {
                name: 'messages-server',
                version: '1.0.0',
            },
            {
                capabilities: {
                    tools: {},
                },
            }
        );

        this.setupToolHandlers();
    }

    setupToolHandlers() {
        // List available tools
        this.server.setRequestHandler(ListToolsRequestSchema, async () => ({
            tools: [
                {
                    name: 'get_recent_messages',
                    description: 'Get recent messages from macOS Messages app',
                    inputSchema: {
                        type: 'object',
                        properties: {
                            limit: {
                                type: 'number',
                                description: 'Number of conversations to check (default: 10)',
                                default: 10
                            },
                            minutes_back: {
                                type: 'number', 
                                description: 'How many minutes back to look for messages (default: 30)',
                                default: 30
                            }
                        }
                    }
                },
                {
                    name: 'find_mfa_codes',
                    description: 'Find MFA/verification codes in recent messages',
                    inputSchema: {
                        type: 'object',
                        properties: {
                            keywords: {
                                type: 'array',
                                items: { type: 'string' },
                                description: 'Keywords to search for (e.g., ["rocket", "bank", "verification"])',
                                default: ['code', 'verification', 'auth']
                            },
                            minutes_back: {
                                type: 'number',
                                description: 'How many minutes back to search (default: 10)',
                                default: 10
                            }
                        }
                    }
                },
                {
                    name: 'send_test_message',
                    description: 'Send a test message (requires setup)',
                    inputSchema: {
                        type: 'object',
                        properties: {
                            phone_number: {
                                type: 'string',
                                description: 'Phone number to send to'
                            },
                            message: {
                                type: 'string',
                                description: 'Message content'
                            }
                        },
                        required: ['phone_number', 'message']
                    }
                }
            ]
        }));

        // Handle tool execution
        this.server.setRequestHandler(CallToolRequestSchema, async (request) => {
            const { name, arguments: args } = request.params;

            try {
                switch (name) {
                    case 'get_recent_messages':
                        return await this.getRecentMessages(args?.limit || 10, args?.minutes_back || 30);
                    
                    case 'find_mfa_codes':
                        return await this.findMFACodes(args?.keywords || ['code', 'verification', 'auth'], args?.minutes_back || 10);
                    
                    case 'send_test_message':
                        return await this.sendTestMessage(args.phone_number, args.message);
                    
                    default:
                        throw new Error(`Unknown tool: ${name}`);
                }
            } catch (error) {
                return {
                    content: [
                        {
                            type: 'text',
                            text: `Error executing ${name}: ${error.message}`
                        }
                    ]
                };
            }
        });
    }

    async getRecentMessages(limit = 10, minutesBack = 30) {
        try {
            const applescript = `
                tell application "Messages"
                    set messageResults to {}
                    try
                        set currentTime to (current date)
                        set timeThreshold to currentTime - (${minutesBack} * 60)
                        
                        repeat with i from 1 to (count of chats)
                            if i > ${limit} then exit repeat
                            try
                                set currentChat to chat i
                                set lastMsg to last message of currentChat
                                set msgDate to date received of lastMsg
                                
                                if msgDate > timeThreshold then
                                    set msgText to text of lastMsg
                                    set chatInfo to "CHAT_" & i & "|DATE:" & (msgDate as string) & "|TEXT:" & msgText
                                    set messageResults to messageResults & {chatInfo}
                                end if
                            end try
                        end repeat
                    end try
                    
                    set AppleScript's text item delimiters to "\\n"
                    set resultString to messageResults as string
                    set AppleScript's text item delimiters to ""
                    
                    return resultString
                end tell
            `;

            const tempScript = join(tmpdir(), 'get_messages.applescript');
            writeFileSync(tempScript, applescript);

            const result = execSync(`osascript "${tempScript}"`, { 
                encoding: 'utf8',
                timeout: 15000
            });

            // Clean up
            if (existsSync(tempScript)) {
                unlinkSync(tempScript);
            }

            const messages = result.trim().split('\\n').filter(msg => msg.length > 0);
            
            return {
                content: [
                    {
                        type: 'text',
                        text: `Found ${messages.length} recent messages:\\n\\n${messages.join('\\n\\n')}`
                    }
                ]
            };

        } catch (error) {
            return {
                content: [
                    {
                        type: 'text',
                        text: `Error accessing Messages: ${error.message}\\n\\nNote: You may need to grant automation permissions to Terminal in System Settings > Privacy & Security > Automation`
                    }
                ]
            };
        }
    }

    async findMFACodes(keywords = ['code', 'verification', 'auth'], minutesBack = 10) {
        try {
            const messages = await this.getRecentMessages(20, minutesBack);
            const messageText = messages.content[0].text;
            
            // Extract MFA codes using regex patterns
            const mfaPatterns = [
                /\\b(\\d{6})\\b/g,                    // 6-digit codes
                /\\b(\\d{4})\\b/g,                    // 4-digit codes  
                /\\b(\\d{8})\\b/g,                    // 8-digit codes
                /code[:\\s]+(\\d+)/gi,               // "Code: 123456"
                /verification[:\\s]+(\\d+)/gi,       // "Verification: 123456"
                /(\\d+)\\s+is\\s+your/gi,            // "123456 is your"
                /your\\s+code\\s+is[:\\s]+(\\d+)/gi   // "Your code is: 123456"
            ];

            const foundCodes = [];
            const messageParts = messageText.split('\\n\\n');
            
            for (const part of messageParts) {
                const lowerPart = part.toLowerCase();
                
                // Check if message contains relevant keywords
                const hasKeyword = keywords.some(keyword => 
                    lowerPart.includes(keyword.toLowerCase())
                );
                
                if (hasKeyword) {
                    for (const pattern of mfaPatterns) {
                        const matches = part.match(pattern);
                        if (matches) {
                            const digits = matches[0].replace(/\\D/g, '');
                            if (digits.length >= 4 && digits.length <= 8) {
                                foundCodes.push({
                                    code: digits,
                                    context: part.substring(0, 200) + '...',
                                    pattern_matched: pattern.toString()
                                });
                            }
                        }
                    }
                }
            }

            if (foundCodes.length > 0) {
                const codesText = foundCodes.map(item => 
                    `Code: ${item.code}\\nContext: ${item.context}\\n---`
                ).join('\\n\\n');
                
                return {
                    content: [
                        {
                            type: 'text',
                            text: `Found ${foundCodes.length} potential MFA codes:\\n\\n${codesText}`
                        }
                    ]
                };
            } else {
                return {
                    content: [
                        {
                            type: 'text',
                            text: `No MFA codes found in recent messages with keywords: ${keywords.join(', ')}`
                        }
                    ]
                };
            }

        } catch (error) {
            return {
                content: [
                    {
                        type: 'text',
                        text: `Error finding MFA codes: ${error.message}`
                    }
                ]
            };
        }
    }

    async sendTestMessage(phoneNumber, message) {
        try {
            const applescript = `
                tell application "Messages"
                    set targetService to 1st service whose service type = SMS
                    set targetBuddy to buddy "${phoneNumber}" of targetService
                    send "${message}" to targetBuddy
                end tell
            `;

            const tempScript = join(tmpdir(), 'send_message.applescript');
            writeFileSync(tempScript, applescript);

            execSync(`osascript "${tempScript}"`, { 
                encoding: 'utf8',
                timeout: 10000
            });

            // Clean up
            if (existsSync(tempScript)) {
                unlinkSync(tempScript);
            }

            return {
                content: [
                    {
                        type: 'text',
                        text: `Message sent to ${phoneNumber}: "${message}"`
                    }
                ]
            };

        } catch (error) {
            return {
                content: [
                    {
                        type: 'text',
                        text: `Error sending message: ${error.message}\\n\\nNote: Sending messages requires additional permissions and may not work in all cases.`
                    }
                ]
            };
        }
    }

    async run() {
        const transport = new StdioServerTransport();
        await this.server.connect(transport);
        console.error('Messages MCP server running on stdio');
    }
}

// Start the server
const server = new MessagesServer();
server.run().catch(console.error);