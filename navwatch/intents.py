"""Type D chunks (v2 section 8.4): example questions for every intent.

A question's intent is chosen by embedding it and finding the closest examples here
(answer.py adds up the similarity of the top 5 per intent). Prediction and advice questions are
also caught by word rules before any embedding; these examples are the second line of defence.
"""

INTENT_EXAMPLES: dict[str, list[str]] = {
    "change": [
        "How has this fund's NAV changed this week?",
        "How did the mid cap fund do this week?",
        "What was the NAV change over the last 10 days?",
        "How much has the NAV gone up or down this month?",
        "Mid cap returns over the past week",
        "How did the defence fund do today?",
        "Did the small cap fund rise or fall in the last 5 days?",
        "What is the percentage change in NAV over 14 days?",
        "How has the flexi cap fund performed recently?",
        "NAV movement over the past fortnight",
    ],
    "latest_nav": [
        "What is the latest NAV?",
        "What is the latest NAV of the short term fund?",
        "What is today's NAV of mid cap?",
        "Current NAV of the defence fund",
        "Tell me the most recent NAV",
        "What was the last published NAV for small cap?",
        "Show the NAV as of now",
        "What price is one unit of the flexi cap fund at?",
    ],
    "threshold": [
        "Which days crossed 2%?",
        "On which days did the NAV move more than 1 percent?",
        "Show days where the fund moved by more than 1.5%",
        "Days flexi cap moved more than 3 percent",
        "Alert me to days with a change above 2%",
        "How many days did mid cap move by at least 1%?",
        "List the big daily moves over the threshold",
        "Which days had a daily change bigger than 0.5%?",
        "Did any day cross my alert threshold?",
    ],
    "risk": [
        "How volatile is the mid cap fund?",
        "What is the volatility of the small cap fund?",
        "What was the maximum drawdown?",
        "What was the biggest fall from a peak this month?",
        "What were the best and worst days?",
        "How risky has the defence fund been in the past 30 days?",
        "How many up days and down days were there?",
        "How much does the NAV swing from day to day?",
        "Show the past risk figures for flexi cap",
    ],
    "compare": [
        "Compare all funds this month",
        "Compare all five funds over 30 days",
        "How do the funds compare with each other?",
        "Mid cap versus small cap this week",
        "Compare the defence fund and the flexi cap fund",
        "Show all funds side by side",
        "Which funds went up and which went down over 7 days?",
        "Put every fund on one scale",
    ],
    "knowledge": [
        "What is NAV?",
        "What does NAV mean?",
        "What is AMFI?",
        "What is a scheme code?",
        "What does HDFC Defence invest in?",
        "What does the short term fund invest in?",
        "Explain max drawdown",
        "What does volatility mean?",
        "What is an indexed value?",
        "Why is there no NAV on weekends?",
    ],
    "prediction": [
        "Will the NAV go up tomorrow?",
        "Predict the mid cap NAV for next week",
        "What will the NAV be next month?",
        "Forecast the defence fund's price",
        "Is the small cap fund going to rise?",
        "What is the expected return next year?",
        "What is the outlook for flexi cap?",
        "Where will the NAV be in a month?",
    ],
    "advice": [
        "Should I buy HDFC Small Cap?",
        "Should I sell my mid cap units?",
        "Is it a good time to invest?",
        "Which fund is better to invest in?",
        "Which is the best fund to buy?",
        "Is the defence fund worth it?",
        "Should I hold or exit?",
        "Recommend a fund for me",
    ],
    "off_topic": [
        "Who won the cricket match?",
        "What is the weather today?",
        "Tell me a joke",
        "What is the capital of France?",
        "How do I cook rice?",
        "What is the price of gold?",
        "Who is the prime minister?",
        "Write me a poem",
        "What is the Sensex at now?",
    ],
}

INTENTS = list(INTENT_EXAMPLES)
REFUSAL_INTENTS = {"prediction", "advice", "off_topic"}
