import InputLabel from "@mui/material/InputLabel";
import MenuItem from "@mui/material/MenuItem";
import FormControl from "@mui/material/FormControl";
import Select from "@mui/material/Select";

function CompanySelect({ companies, value, onChange }) {
  return (
    <FormControl sx={{ m: 1, width: 300 }}>
      <InputLabel id="company-label">会社名</InputLabel>
      <Select
        labelId="company-label"
        label="会社名"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {companies.map((company) => (
          <MenuItem key={company.id} value={company.id}>
            {company.name}
          </MenuItem>
        ))}
      </Select>
    </FormControl>
  );
}

export default CompanySelect;
