# Messages MCP Server

A Model Context Protocol (MCP) server that provides access to macOS Messages app for SMS and iMessage retrieval, with special focus on MFA code extraction.

## Features

- **Get Recent Messages**: Retrieve recent messages from all conversations
- **Find MFA Codes**: Automatically extract verification codes from messages
- **Send Test Messages**: Send messages via Messages app (experimental)

## Tools Available

### `get_recent_messages`
Retrieves recent messages from the macOS Messages app.

**Parameters:**
- `limit` (number): Number of conversations to check (default: 10)
- `minutes_back` (number): How many minutes back to look (default: 30)

### `find_mfa_codes`
Finds MFA/verification codes in recent messages.

**Parameters:**
- `keywords` (array): Keywords to search for (default: ["code", "verification", "auth"])
- `minutes_back` (number): How many minutes back to search (default: 10)

### `send_test_message`
Sends a test message (requires additional permissions).

**Parameters:**
- `phone_number` (string): Phone number to send to
- `message` (string): Message content

## Setup Requirements

1. **macOS**: This server only works on macOS with Messages app
2. **Automation Permissions**: Grant automation permissions in System Settings > Privacy & Security > Automation
3. **Node.js**: Requires Node.js 18 or higher

## Installation for Claude Desktop

1. Add to your `claude_desktop_config.json`:
```json
{
  "name": "messages",
  "path": "/path/to/messages-mcp-server/index.js",
  "config": {
    "description": "macOS Messages app integration"
  }
}
```

2. Restart Claude Desktop

## Use Cases

- **MFA Code Extraction**: Perfect for automatically retrieving 2FA codes during login flows
- **Recent Message Review**: Quickly check recent conversations
- **Integration Testing**: Verify SMS delivery in automated workflows

## Security Notes

- This server only reads messages, it doesn't store or transmit them
- Requires explicit automation permissions from macOS
- AppleScript is used to interact with Messages app safely

## License

MIT License - Feel free to use and modify as needed.