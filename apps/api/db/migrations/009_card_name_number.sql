-- Quita el número pegado al final del nombre ("Blanche - 090/071" → "Blanche"); el sync ya lo hace para productos nuevos.
update products
set name = left(name, length(name) - length(substring(name from ' - [^ ]+$')))
where number is not null
  and name ~ ' - [^ ]+$'
  and regexp_replace(upper(substring(name from ' - ([^ ]+)$')), '(^|/)0+([0-9])', '\1\2', 'g')
    = regexp_replace(upper(trim(number)), '(^|/)0+([0-9])', '\1\2', 'g');
