# Country calling code data

The onboarding selector contains 250 country and territory entries, each with an ISO 3166-1 alpha-2 identifier, display name, flag and international calling code.

Calling-code assignments are normalized against Google's maintained libphonenumber numbering-plan metadata:
https://github.com/google/libphonenumber/blob/master/resources/PhoneNumberMetadata.xml

The source metadata is licensed under Apache License 2.0. Countries and territories that do not have independent numbering-plan metadata are listed with the shared/parent numbering prefix used for their numbering arrangement. Shared calling codes remain separate country choices, for example the +1 North American Numbering Plan and +7.

The country-name and flag display data originated from CountryKit:
https://github.com/ProgrammerNomad/CountryKit
