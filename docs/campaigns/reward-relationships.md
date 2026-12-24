# Relationships
Requires means every named earlier selection must remain present. Exclusion is checked in both directions. Replacement removes earlier rewards only if all remaining dependencies survive and no confirmed lock would be broken. Group order resolves conflicts.

To model a lower tier blocking a higher one, place both in a customer choice group, set a limit of one and enable confirmation locking. A confirmed low reward excludes a subsequent high choice. Disable locking to compare reversible choices. To allow both, choose cumulative and remove any explicit exclusions. These are configuration examples, not Yalda terms.

Confirmed choices are saved in the authenticated account cart and restored across
sessions. Checkout compares the saved choices and campaign versions with the
current server quote. The group lock begins when an order reserves the reward,
as configured in the admin panel, and lasts until reservation release or version
expiry. Cross-campaign locks and independently configurable lock lifetimes
remain unavailable.
