# Telegram

RailWatch sends reminders through your own bot. It only makes outgoing connections, so no public address is needed. Use a bot nothing else uses.

## Set up the bot

1. Open [BotFather](https://t.me/BotFather) and send `/newbot`. Choose a name and a username ending in `bot`.
2. In RailWatch, open **Settings → Telegram**. Enter the username without `@` and the token, then save.
3. Copy the `/connect …` command RailWatch shows and send it to your bot. It works once, for ten minutes. RailWatch connects within a minute.
4. Send a test reminder.

The token is stored encrypted and is never shown again. Changing the bot disconnects your chat. Sending `/stop` to the bot pauses reminders.

## Sign in with Telegram instead of a code

This is optional and needs an address Telegram accepts. In BotFather, open the bot's **Login Widget** settings and register your RailWatch address and the callback URL shown in **Settings → Telegram**. Then enter the login client ID and secret there.

## Make the bot look like RailWatch

In BotFather, send `/mybots`, choose the bot, then **Edit Bot**. Use [railwatch-avatar.png](assets/telegram/railwatch-avatar.png) as the picture and [railwatch-welcome.png](assets/telegram/railwatch-welcome.png) as the description picture.

> Your journeys. Right on time. RailWatch reminds you when booking opens for your train trips. Send /stop to pause. Book and cancel tickets on IRCTC.

Reminders show the route, the dates and the opening time. They never include a PNR, passenger names or notes.
