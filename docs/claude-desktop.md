# Boards for Claude Desktop

Claude Desktop can work on the boards of a [persuader-server](https://github.com/UXMichael/persuader-server): it finds
the work items that are assigned to "Claude", reads them with their attachments, changes and comments on them. The
installed persuader workbench is the MCP server for this; nothing else has to be installed.

You need persuader workbench 0.36.0, persuader-server 0.23.0 and Claude Desktop on the same computer.

## Set it up

1. In persuader workbench, open the page **Projects** and sign in to the server.
2. Click **Connect Claude Desktop** at the top of the page and then **Save extension**. The file, for example
   `persuader-boards-example-com.mcpb`, holds only the path of the workbench on your computer and the address of the
   server: it works only on this computer, and an update of the workbench needs no new one.
3. In Claude Desktop, open **Settings**, there **Desktop app**, and click **Manage** next to **Extensions**. Under
   **Advanced settings**, click **Install Extension…** and choose the file. In older versions **Extensions** is directly
   in the settings. Claude Desktop may say that the extension is not verified, because it was made on your computer.

Each server has an extension of its own.

### Without the extension

The guide in the workbench also shows a text for the settings file of Claude Desktop, for example on Windows:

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

1. If the settings of Claude Desktop have no page **Developer**, choose **Help**, **Troubleshooting**, **Enable Developer
   Mode** in its menu (☰ on Windows).
2. Open **Settings**, there **Developer**, and click **Edit Config**. Open the file `claude_desktop_config.json` that is
   shown in a text editor, insert the text and save it. If the file has `mcpServers` already, add only the entry
   `persuader` to it.
3. Quit Claude Desktop completely, also its icon in the notification area or menu bar, and start it again.

On Windows some installations
[read another file](https://github.com/anthropics/claude-code/issues/26073) than **Edit Config** shows, below
`%LOCALAPPDATA%\Packages\Claude_pzs8sxrjxfjjc\LocalCache\Roaming\Claude`. The extension avoids this.

### Claude Code

Claude Code has settings of its own. Add the server in a terminal, with the path and the address of the text above and
single backslashes:

```sh
claude mcp add --scope user persuader -- "C:\Users\ada\AppData\Local\persuader\persuader-desktop.exe" --mcp https://persuader.example.com/
```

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
| `persuader` is not listed | Is the extension turned on? Without it: is the file valid JSON, with two backslashes in each place of a Windows path? Was Claude Desktop closed completely? |
| "the user is not signed in to the server" | Sign in again in persuader workbench; Claude Desktop does not have to be restarted. |
| "the server is too old" | The server needs version 0.23.0 for this. |
| the program was moved or installed elsewhere | Save and install the extension again, or copy the text again. |

Claude Desktop writes what goes wrong to a file `mcp-server-persuader….log`, on Windows in `%APPDATA%\Claude\logs` or
`%LOCALAPPDATA%\Claude\logs`, on macOS in `~/Library/Logs/Claude`.
