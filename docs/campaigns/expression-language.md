# Numeric expressions

Each condition can use the original single operation or a multi-step formula.
The form and workflow editors share the same formula editor and save the
same validated definition. Existing conditions retain their original behavior.

Formula leaves are registered scenario fields or nonnegative integer constants.
Binary operations are addition, subtraction, multiplication, integer division,
percentage, minimum and maximum. Division truncates toward zero. Percentage
calculates the left operand times the right operand divided by 100. Formulas
are limited to depth four, counting the root as zero, and 31 nodes. No code or external expressions run.

Calculations use BigInt and reject intermediate results outside the safe
integer range. A zero divisor or invalid calculation makes the entire rule
ineligible, including rules using negative or maximum-count condition groups.
The simulation identifies the invalid calculation. Checkout evaluates only
server-derived values. Percentage discounts still require a positive cap and
cannot exceed the remaining subtotal.

Time arithmetic, collection aggregates and text operations are unavailable.
