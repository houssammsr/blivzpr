import { type SVGProps } from 'react'
import Image from 'next/image'

export default function Salesforce(props: SVGProps<SVGSVGElement>) {
    return (
        <Image 
            src="/Salesforce.svg"
            alt="Salesforce"
            width={32}
            height={32}
            className="size-8"
        />
    )
}
