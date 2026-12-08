# How NAVWatch works

NAVWatch follows a five-step pipeline: Load, Clean, Chunk, Embed and Store. It loads each fund's NAV history from MFapi.in, cleans it (valid dates and NAVs, no duplicates, oldest first), splits it into small text chunks, turns each chunk into an embedding and stores everything in a vector database called ChromaDB.

Every evening at 23:30 IST, and again at 09:00 IST as a catch-up, NAVWatch fetches the five funds and saves every NAV dated after the last saved one. A run that was missed or failed is filled in by the next run, and no date is ever saved twice.

Exact numbers never come from similarity search. Every NAV is stored as exact text in the chunk's metadata, and every calculation reads the records it needs by fund and date range. Similarity search is used only to understand the question and to find explanation text such as this.

A period change runs from a start entry to the latest saved entry. For a period of N days, the start entry is the latest saved entry on or before the latest NAV date minus N days. If no entry is that old, the earliest saved entry is used and the answer says that it covers a shorter period.

The change in percent is the end NAV minus the start NAV, divided by the start NAV, times 100. The daily change compares each entry with the entry saved just before it. All arithmetic uses exact decimals; results are rounded only for display, NAVs to 4 decimal places and percentages to 2.

Alerts flag a day when its daily change, up or down, is at least the threshold you chose. The comparison uses the unrounded change, so a move of 0.996 percent is shown rounded as 1.00 but does not cross a 1 percent threshold.

Questions are understood in a fixed order. First, word rules refuse empty questions, predictions and advice. Then the question is embedded and compared with example questions to find its type, and the fund is found from its name, from the fund pages or from the fund you selected. The period and the threshold are read from the words of the question.

NAVWatch has seven guardrails. Every change is calculated in code. Every figure shows its date range. It never predicts future NAVs. Every answer carries the disclaimer. It declines questions it cannot answer. It gives no advice and never ranks funds as better or worse. Every number can be explained with the entries and the formula used.

Past performance doesn't guarantee future returns. NAVWatch is not investment advice.
