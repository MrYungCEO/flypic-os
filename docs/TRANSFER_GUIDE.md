# How to Transfer This Project

This guide explains how to get this `nanocanvas-workflow_builder` project running on a new computer.

## Step 1: Get the Code

First, you need the files on the new computer.
-   **Option A (GitHub):** If the code is on GitHub, use `git clone <your-repo-url>`.
-   **Option B (Manual):** Copy the entire project folder to the new computer.

## Step 2: Get the "Keys" (Important!)

This project needs special passwords (Environment Variables) to work (like connecting to the database or processing payments).

1.  Create a new file named `.env` in the main folder of the project.
2.  You need to fill this file with the correct keys.
3.  **Read the [Env Variables Guide](./ENV_VARIABLES.md)** for the exact list of what you need and where to find them.

> **Note:** Without these keys, the website will not work.

## Step 3: Install the "Engine"

The project uses many tools to run. You need to install them.

1.  Open your terminal (Command Prompt, Terminal, etc.).
2.  Navigate to the project folder.
3.  Type this command and hit Enter:
    ```bash
    npm install
    ```
4.  Wait for it to finish.

## Step 4: Connect the Database

Now we need to make sure the database understands our project structure.

1.  In the same terminal, type:
    ```bash
    npx prisma generate
    ```

## Step 5: Start the App

You are ready!

1.  Type this command:
    ```bash
    npm run dev
    ```
2.  Open your web browser and go to `http://localhost:3000`.

## Questions?
Check `docs/ENV_VARIABLES.md` if you are stuck on Step 2.
