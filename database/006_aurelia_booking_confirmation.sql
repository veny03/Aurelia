begin;

update aurelia.knowledge_base
set answer = 'Choose Book a time on the Aurelia website to reserve a 30-minute consultation. Appointments are available 24 hours to 30 days ahead. The website shows your appointment date and time after booking. The street address in Ikeja GRA, Lagos is pending. Email damilolaotitokoro@gmail.com to confirm the address before travelling.',
    updated_at = current_timestamp
where knowledge_id = 'aurelia-owner-booking';

update aurelia.knowledge_base
set answer = 'Email damilolaotitokoro@gmail.com with your appointment date and time and the contact details you booked with. Give the care team at least 24 hours'' notice when possible. For a same-day change, email as soon as you can. There is no cancellation fee at launch.',
    updated_at = current_timestamp
where knowledge_id = 'aurelia-owner-changes';

commit;
