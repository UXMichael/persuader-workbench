# Boards for Claude Desktop

Claude Desktop can work on the boards of a [persuader-server](https://github.com/UXMichael/persuader-server): it finds
the work items that are assigned to "Claude", reads them with their attachments, changes and comments on them. The
installed persuader workbench is the MCP server for this; nothing else has to be installed.

You need persuader workbench 0.35.0, persuader-server 0.23.0 and Claude Desktop on the same computer.

## Set it up

1. In persuader workbench, open the page **Projects** and sign in to the server.
2. Click **Connect Claude Desktop** at the top of the page. It shows a text with the path of the program on your
   computer, for example on Windows:

   ```json
   {
     "mcpServers": {
       "persuader": {
         "command": "C:\\Users\\ada\\AppData\\Local\\persuader\\persuader-desktop.exe",
         "args": ["--mcp", "https://persuader.example.com/"]
       }
     }
   }
   ```

3. In Claude Desktop, open **Settings**, there **Developer**, and click **Edit Config**. Open the file
   `claude_desktop_config.json` that is shown in a text editor, insert the text and save it. If the file has
   `mcpServers` already, add only the entry `persuader` to it.
4. Quit Claude Desktop completely, also its icon in the notification area or menu bar, and start it again.
5. Open the menu with the tools of the message field: `persuader` is listed there with its tools.

For a second server add another entry with a name of its own, such as `persuader-test`, and its address.

## Work with it

Choose **Claude** in the field "Assigned to" of a work item, set a priority, and write in Claude Desktop, for example:

> Which work items are assigned to you? Begin with the most important one.

| Tool | |
|---|---|
| `my_work` | the open work items of all boards that are assigned to Claude, by priority |
| `list_projects`, `read_project`, `read_board`, `read_item` | what there is to do |
| `read_attachment` | a picture, or the text of a text file or PDF: in pieces, or only the places with some words |
| `create_board`, `create_milestones`, `create_items` | something new |
| `update_item`, `move_item`, `comment_item`, `add_attachment`, `update_milestone` | changes |

## What Claude may do

- It works with your sign-in, so it sees and changes what you may see and change. Its comments begin with `[Claude]`,
  because the server shows them under your name.
- There is no tool to delete something, and none to move a work item to "Done".
- Claude Desktop asks you before it uses a tool, until you allow a tool for good. Those that only read are marked.
- What it reads goes to Anthropic as part of your conversation. Other people write descriptions, comments and
  attachments: look at what Claude wants to change before you allow it.
- Claude Desktop never sees the token of the server.

## When it does not work

| | |
|---|---|
| `persuader` is not listed | Is the file valid JSON, with two backslashes in each place of a Windows path? Was Claude Desktop closed completely? |
| "the user is not signed in to the server" | Sign in again in persuader workbench; Claude Desktop does not have to be restarted. |
| "the server is too old" | The server needs version 0.23.0 for this. |
| the program was moved or installed elsewhere | Copy the text again. |

Claude Desktop writes what goes wrong to `mcp-server-persuader.log`, on Windows in `%APPDATA%\Claude\logs`, on macOS in
`~/Library/Logs/Claude`.
