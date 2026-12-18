import InputLabel from "@mui/material/InputLabel";
import MenuItem from "@mui/material/MenuItem";
import FormControl from "@mui/material/FormControl";
import Select from "@mui/material/Select";

function PartsSelect(props) {
  return (
    <FormControl sx={{ m: 1, width: 300 }}>
      <InputLabel id="part-label">品番/製造番号</InputLabel>
      <Select
        labelId="part-label"
        label="品番/製造番号"
        value={props.value}
        onChange={(e) => props.setSelectedCode(e.target.value)}
      >
        {props.parts.map((part) => (
          <MenuItem key={part.id} value={part.code_text}>
            {part.part_no} / {part.serial_no}
          </MenuItem>
        ))}
      </Select>
    </FormControl>
  ); // 部品の一覧から、1つの部品を選ぶ
}

export default PartsSelect;
