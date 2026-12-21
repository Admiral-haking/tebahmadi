# Numeric expressions
Choose a registered scenario field, one arithmetic transform, an unsigned integer operand, comparison and integer threshold. Available transforms are identity, addition, subtraction, multiplication, integer division, percentage, minimum and maximum. Comparisons are equality, inequality and strict or inclusive numeric bounds. Input values are nonnegative safe integers. Intermediate arithmetic uses BigInt. Division truncates and unsafe output fails. Percentage discounts require a positive cap and cannot exceed the remaining subtotal. Administrative scenarios are never accepted as authoritative payment values.

Named composite formulas, time arithmetic, collection aggregates and text operators are not supported.
